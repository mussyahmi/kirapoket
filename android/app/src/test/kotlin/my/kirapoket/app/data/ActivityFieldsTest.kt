package my.kirapoket.app.data

import kotlin.test.Test
import kotlin.test.assertEquals

/** Every activity names its client, so the admin page can split users by platform. */
class ActivityFieldsTest {
    @Test fun anActivityFromThePhoneSaysAndroid() {
        val fields = activityFields(uid = "u", type = "transaction_add", description = "Added RM 5.00", timestamp = "t")
        assertEquals("android", fields["platform"])
        assertEquals("u", fields["userId"])
        assertEquals("transaction_add", fields["type"])
        assertEquals("Added RM 5.00", fields["description"])
        assertEquals("t", fields["timestamp"])
    }
}
