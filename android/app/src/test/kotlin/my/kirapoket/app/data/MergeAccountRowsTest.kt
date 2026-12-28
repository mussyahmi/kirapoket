package my.kirapoket.app.data

import kotlin.test.Test
import kotlin.test.assertEquals
import my.kirapoket.core.Transaction
import my.kirapoket.core.TxType

/** An account's all-time list reads money out of it and transfers into it, as two queries. */
class MergeAccountRowsTest {
    @Test fun aTransferIntoTheAccountIsListedOnce() {
        val t = Transaction(id = "t1", type = TxType.TRANSFER, date = "2026-12-01", accountId = "bank", toAccountId = "bank")
        assertEquals(listOf("t1"), mergeAccountRows(listOf(t), listOf(t)).map { it.id })
    }

    @Test fun rowsAreNewestFirst() {
        val old = Transaction(id = "a", date = "2026-10-01", accountId = "bank")
        val new = Transaction(id = "b", type = TxType.TRANSFER, date = "2026-12-01", accountId = "cash", toAccountId = "bank")
        assertEquals(listOf("b", "a"), mergeAccountRows(listOf(old), listOf(new)).map { it.id })
    }
}
