package in.gov.nexus.lmis.intelligence.model;

import java.time.Instant;
import java.util.Map;

public record HealthResponse(
        String status,
        String service,
        String version,
        Instant timestamp,
        Map<String, String> dependencies
) {
}
