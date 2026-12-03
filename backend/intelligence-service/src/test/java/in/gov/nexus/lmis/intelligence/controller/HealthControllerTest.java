package in.gov.nexus.lmis.intelligence.controller;

import in.gov.nexus.lmis.intelligence.model.HealthResponse;
import in.gov.nexus.lmis.intelligence.service.HealthService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.Map;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(HealthController.class)
class HealthControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private HealthService healthService;

    @Test
    void internalHealthReturnsOk() throws Exception {
        HealthResponse response = new HealthResponse(
                "ok",
                "nexus-intelligence-service",
                "0.1.0",
                Instant.now(),
                Map.of("mongodb", "skipped")
        );
        when(healthService.getHealthStatus(false)).thenReturn(response);

        mockMvc.perform(get("/internal/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ok"))
                .andExpect(jsonPath("$.service").value("nexus-intelligence-service"))
                .andExpect(jsonPath("$.dependencies.mongodb").value("skipped"));
    }

    @Test
    void internalHealthRejectsInvalidCheckDbParam() throws Exception {
        mockMvc.perform(get("/internal/health").param("checkDb", "invalid"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAMETER"));
    }
}
