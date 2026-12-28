package my.kirapoket.app.transactions

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.test.runTest

/**
 * A category's all-time list is read again when the category changes or after
 * an edit; the read in flight is then cancelled. A cancelled read is not a
 * failed one: reporting it as failed left "Couldn't load these transactions"
 * on screen over a list that was loading fine.
 */
class AllTimeScopeTest {
    @Test fun aCancelledReadIsNotReportedAsFailed() = runTest {
        assertFailsWith<CancellationException> {
            loadAllTimeScope(ScopeKind.CATEGORY, "food") { throw CancellationException("superseded") }
        }
    }

    @Test fun aFailedReadIsReportedAsFailed() = runTest {
        val scope = loadAllTimeScope(ScopeKind.CATEGORY, "food") { error("offline") }
        assertEquals("food", scope.id)
        assertTrue(scope.failed)
    }

    @Test fun aReadThatLandsCarriesItsRows() = runTest {
        val scope = loadAllTimeScope(ScopeKind.CATEGORY, "food") { emptyList() }
        assertEquals(emptyList(), scope.transactions)
        assertEquals(false, scope.failed)
    }

    @Test fun anAccountScopeKeepsItsKind() = runTest {
        val scope = loadAllTimeScope(ScopeKind.ACCOUNT, "bank") { emptyList() }
        assertEquals(ScopeKind.ACCOUNT, scope.kind)
        assertEquals("bank", scope.id)
    }
}
