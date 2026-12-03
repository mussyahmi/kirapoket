package my.kirapoket.core

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * Which rows the phone's form may edit. Android-only, so no fixture: the
 * rule is what the phone's form can show without dropping a field.
 */
class CanEditOnPhoneTest {

    private val expense = Transaction(type = TxType.EXPENSE, amount = 10.0, date = "2026-12-03", accountId = "a")

    @Test fun `a plain expense, income and transfer are editable`() {
        assertTrue(canEditOnPhone(expense))
        assertTrue(canEditOnPhone(expense.copy(type = TxType.INCOME, source = IncomeSource.BORROWED)))
        assertTrue(canEditOnPhone(expense.copy(type = TxType.TRANSFER, toAccountId = "b")))
    }

    @Test fun `an expense with someone else's money is, now the form asks whose money`() {
        assertTrue(canEditOnPhone(expense.copy(forOthers = true)))
        assertTrue(canEditOnPhone(expense.copy(othersAmount = 4.0)))
    }

    @Test fun `anything that settled a debt is not, whatever its type`() {
        assertFalse(canEditOnPhone(expense.copy(settledDebtIds = listOf("d"))))
        assertFalse(canEditOnPhone(expense.copy(type = TxType.TRANSFER, toAccountId = "b", settledDebtIds = listOf("d"))))
    }
}
