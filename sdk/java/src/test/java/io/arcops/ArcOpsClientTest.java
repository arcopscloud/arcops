package io.arcops;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

public class ArcOpsClientTest {
    @Test
    public void testClientInstantiation() {
        ArcOpsClient client = new ArcOpsClient("http://localhost:8000", "test_key", null, "tenant_1", null);
        assertNotNull(client.auth);
        assertNotNull(client.db);
        assertNotNull(client.kv);
        assertNotNull(client.state);
        assertNotNull(client.queue);
        assertNotNull(client.pubsub);
        assertNotNull(client.secret);
        assertNotNull(client.cron);
        assertNotNull(client.storage);
        assertNotNull(client.deploy);
    }
}
