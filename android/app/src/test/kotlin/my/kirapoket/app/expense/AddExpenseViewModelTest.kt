package my.kirapoket.app.expense

import java.time.LocalDate
import java.time.LocalTime
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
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
import my.kirapoket.app.data.Profile
import my.kirapoket.app.data.SaveOutcome
import my.kirapoket.app.data.TransactionWriter
import my.kirapoket.core.BalanceEffect
import my.kirapoket.core.CycleRange
import my.kirapoket.core.Transaction
import my.kirapoket.core.TxType

/** The same cases as iOS's AddExpenseModelTests, so the two forms cannot drift. */
@OptIn(ExperimentalCoroutinesApi::class)
class AddExpenseViewModelTest {
    private val main = StandardTestDispatcher()

    @BeforeTest fun setUp() = Dispatchers.setMain(main)

    @AfterTest fun tearDown() = Dispatchers.resetMain()

    /** Holds every write until told to answer, as a slow network does. */
    private class SuspendingWriter : TransactionWriter {
        var adds = 0
        private val waiting = mutableListOf<CompletableDeferred<SaveOutcome>>()

        override suspend fun addTransaction(
            uid: String,
            fields: Map<String, Any>,
            effect: BalanceEffect,
            activityDescription: String,
        ): SaveOutcome {
            adds += 1
            return CompletableDeferred<SaveOutcome>().also { waiting += it }.await()
        }

        override suspend fun updateTransaction(
            uid: String,
            id: String,
            fields: Map<String, Any?>,
            effect: BalanceEffect,
            activityDescription: String,
        ): SaveOutcome = SaveOutcome.Saved(id)

        /** Answers every write waiting, so a second one fails the test rather than hanging it. */
        fun answer() {
            waiting.forEach { it.complete(SaveOutcome.Saved("new")) }
            waiting.clear()
        }
    }

    private val data = CycleData(
        profile = Profile(salaryDay = 25, cycleStarts = emptyMap()),
        accounts = listOf(Account(id = "bank", name = "Bank", type = "bank", balance = 100.0, archived = false, earmarked = false)),
        categories = emptyList(),
        transactions = emptyList(),
    )
    private val cycle = CycleRange(LocalDate.parse("2026-11-25"), LocalDate.parse("2026-12-24"))

    private fun model(writer: SuspendingWriter, editing: Transaction? = null) = AddExpenseViewModel(
        uid = "u",
        data = data,
        cycle = cycle,
        editing = editing,
        repository = writer,
        today = LocalDate.parse("2026-12-04"),
        now = LocalTime.of(14, 5),
    )

    private fun newTransfer(writer: SuspendingWriter) = model(writer).apply {
        setType(TxType.TRANSFER) // no category needed; the save itself is what is tested
        setAmount("12.5")
        setAccount("bank")
    }

    @Test
    fun twoSavesWhileTheFirstIsInFlightWriteOnce() = runTest(main) {
        val w = SuspendingWriter()
        val m = newTransfer(w)
        m.save()
        m.save()
        advanceUntilIdle()
        w.answer()
        advanceUntilIdle()
        assertEquals(1, w.adds, "one tap, one row")
        assertEquals("new", m.form.value.saved?.id)
    }

    /** Review finding: a tap while the closing form animates away must not log it again. */
    @Test
    fun aSecondSaveAfterASuccessfulOneWritesNothing() = runTest(main) {
        val w = SuspendingWriter()
        val m = newTransfer(w)
        m.save()
        advanceUntilIdle()
        w.answer()
        advanceUntilIdle()
        m.save()
        advanceUntilIdle()
        w.answer()
        advanceUntilIdle()
        assertEquals(1, w.adds)
    }

    /** Review finding: a row whose account was deleted on the web still opens a confirm that can save. */
    @Test
    fun aRowOnADeletedAccountStillPreviewsAndSaves() = runTest(main) {
        val old = Transaction(id = "t1", type = TxType.TRANSFER, amount = 20.0, date = "2026-12-01", accountId = "gone", toAccountId = "bank")
        val m = model(SuspendingWriter(), editing = old)
        m.setNote("fixed the note")
        m.submit()
        assertTrue(m.form.value.confirming)
        val preview = m.preview(m.form.value)
        assertNotNull(preview, "the confirm sheet has something to show")
        assertEquals("Unknown account", preview.accountName)
        assertFalse(preview.impacts.any { it.account.id == "gone" })
    }
}
