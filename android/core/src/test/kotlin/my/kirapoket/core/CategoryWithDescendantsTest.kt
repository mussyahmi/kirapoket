package my.kirapoket.core

import kotlin.test.Test
import kotlin.test.assertEquals

/** What "See all" narrows the list to. Android-only so far, so not in a fixture. */
class CategoryWithDescendantsTest {
    private val cats = listOf(
        Category(id = "l3", level = 3, parentId = "l2"),
        Category(id = "l2", level = 2, parentId = "l1"),
        Category(id = "l1", level = 1),
        Category(id = "other", level = 2, parentId = "l1b"),
    )

    @Test
    fun `an item is only itself`() = assertEquals(setOf("l3"), categoryWithDescendants(cats, "l3"))

    @Test
    fun `a root takes every level under it, in any order`() =
        assertEquals(setOf("l1", "l2", "l3"), categoryWithDescendants(cats, "l1"))
}
