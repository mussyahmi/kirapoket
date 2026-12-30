package my.kirapoket.app.home

import java.time.LocalDate
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import my.kirapoket.app.data.Account
import my.kirapoket.app.data.CycleData
import my.kirapoket.app.data.CycleSource
import my.kirapoket.app.data.Profile
import my.kirapoket.app.data.SaveOutcome
import my.kirapoket.core.BalanceEffect
import my.kirapoket.core.Category
import my.kirapoket.core.ForecastItem
import my.kirapoket.core.Transaction

/** The same case as iOS's HomeModelTests, so the two phones cannot drift. */
@OptIn(ExperimentalCoroutinesApi::class)
class HomeViewModelTest {
    private val main = StandardTestDispatcher()

    @BeforeTest fun setUp() = Dispatchers.setMain(main)

    @AfterTest fun tearDown() = Dispatchers.resetMain()

    /** What the server holds is read when a load reads it; [gate] holds a read after that, as a slow network does. */
    private class FakeSource : CycleSource {
        var serverName = "v1"
        var gate: CompletableDeferred<Unit>? = null
        /** Holds the rows' reads, which is what a cycle step waits on. */
        var rowsGate: CompletableDeferred<Unit>? = null
        /** Profile reads from this one on fail. */
        var failFrom = Int.MAX_VALUE
        private var profileReads = 0

        override suspend fun loadProfile(uid: String): Profile {
            if (++profileReads >= failFrom) error("offline")
            return Profile(salaryDay = 25, cycleStarts = emptyMap())
        }

        override suspend fun loadCycle(uid: String, profile: Profile, startDate: String, endDate: String): CycleData {
            val name = serverName
            gate?.await()
            return CycleData(
                profile = profile,
                accounts = listOf(Account(id = "bank", name = "Bank", type = "bank", balance = 100.0, archived = false, earmarked = false)),
                categories = listOf(Category(id = "c", name = name, level = 3)),
                transactions = emptyList(),
            )
        }

        override suspend fun loadTransactionsBetween(uid: String, startDate: String, endDate: String): List<Transaction> {
            rowsGate?.await()
            return emptyList()
        }

        override suspend fun hasTransactionBefore(uid: String, date: String) = false

        override suspend fun deleteTransaction(uid: String, id: String, effect: BalanceEffect, activityDescription: String) =
            SaveOutcome.Saved(id)
    }

    /** A save during a running refresh (a reorder, then an edit) must not leave what the running one read before the edit on screen. */
    @Test fun aRefreshAskedForDuringOneReadsAgainAfterIt() = runTest(main) {
        val src = FakeSource()
        val vm = HomeViewModel(src)
        vm.load("u", today = LocalDate.of(2026, 12, 28))
        advanceUntilIdle()

        val gate = CompletableDeferred<Unit>()
        src.gate = gate
        vm.refresh("u") { }
        advanceUntilIdle()
        assertTrue(vm.state.value.refreshing, "the first refresh is reading")

        src.serverName = "v2"
        vm.refresh("u") { }
        src.gate = null
        gate.complete(Unit)
        advanceUntilIdle()

        assertEquals("v2", vm.state.value.data?.categories?.first()?.name, "the edit that landed mid-refresh is on screen")
        assertEquals(false, vm.state.value.refreshing)
    }

    private val written = listOf(ForecastItem(id = "9", label = "Bonus", amount = 100.0))

    /**
     * Expected income saved while a cycle step reads: the step must not put
     * the old list back, or the next save would write it to the server.
     */
    @Test fun aForecastRecordedDuringACycleStepSurvivesIt() = runTest(main) {
        val src = FakeSource()
        val vm = HomeViewModel(src)
        vm.load("u")
        advanceUntilIdle()

        val gate = CompletableDeferred<Unit>()
        src.rowsGate = gate
        vm.step("u", -1) { }
        advanceUntilIdle()
        assertTrue(vm.state.value.refreshing, "the step is reading")

        vm.recordForecast(written)
        src.rowsGate = null
        gate.complete(Unit)
        advanceUntilIdle()

        assertEquals(-1, vm.state.value.offset)
        assertEquals(written, vm.state.value.data?.profile?.forecastIncome)
    }

    /** The same during a refresh whose profile was read before the save, and whose second read then fails. */
    @Test fun aForecastRecordedDuringARefreshSurvivesItWhenTheSecondReadFails() = runTest(main) {
        val src = FakeSource()
        val vm = HomeViewModel(src)
        vm.load("u")
        advanceUntilIdle()

        val gate = CompletableDeferred<Unit>()
        src.gate = gate
        vm.refresh("u") { }
        advanceUntilIdle()
        assertTrue(vm.state.value.refreshing, "the refresh is reading")

        vm.recordForecast(written)
        src.failFrom = 3
        src.gate = null
        gate.complete(Unit)
        advanceUntilIdle()

        assertEquals(false, vm.state.value.refreshing)
        assertEquals(written, vm.state.value.data?.profile?.forecastIncome)
    }
}
