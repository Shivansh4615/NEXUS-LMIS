package in.gov.nexus.lmis.intelligence.controller;

import in.gov.nexus.lmis.intelligence.model.HealthResponse;
import in.gov.nexus.lmis.intelligence.service.HealthService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/internal")
public class HealthController {

    private final HealthService healthService;

    public HealthController(HealthService healthService) {
        this.healthService = healthService;
    }

    @GetMapping("/health")
    public ResponseEntity<HealthResponse> health(
            @RequestParam(name = "checkDb", defaultValue = "false") boolean checkDb
    ) {
        return ResponseEntity.ok(healthService.getHealthStatus(checkDb));
    }
}
