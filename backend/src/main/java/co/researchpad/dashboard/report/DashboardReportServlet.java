package co.researchpad.dashboard.report;

import com.mongodb.client.MongoDatabase;
import org.bson.Document;

import javax.servlet.ServletException;
import javax.servlet.annotation.WebServlet;
import javax.servlet.http.HttpServlet;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.PrintWriter;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.stream.Collectors;

/**
 * Servlet exposing GET/POST /dashboard/report (admin-only).
 * Follows the existing `getdocs` servlet conventions:
 * - Validates `appkey` and `apikey` headers + admin privileges
 * - Accepts query parameters or POST form (`jsondata=...`) / JSON body
 * - Returns JSON from MongoDB aggregation over `linksharing` (`rlinksharing`)
 */
@WebServlet(name = "DashboardReportServlet", urlPatterns = {"/dashboard/report"})
public class DashboardReportServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;
    private transient DashboardReportService reportService;

    @Override
    public void init() throws ServletException {
        super.init();
        Object dbAttr = getServletContext().getAttribute("mongoDatabase");
        if (dbAttr instanceof MongoDatabase) {
            this.reportService = new DashboardReportService((MongoDatabase) dbAttr);
        }
    }

    /** Visible for dependency injection in tests or custom bootstrapper. */
    public void setReportService(DashboardReportService reportService) {
        this.reportService = reportService;
    }

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        handleRequest(req, resp);
    }

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        handleRequest(req, resp);
    }

    private void handleRequest(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        resp.setContentType("application/json; charset=UTF-8");

        if (reportService == null) {
            resp.setStatus(HttpServletResponse.SC_INTERNAL_SERVER_ERROR);
            writeJson(resp, new Document("error", "Report service not initialized (mongoDatabase missing)"));
            return;
        }

        ReportAuthSupport.AuthResult auth = ReportAuthSupport.authorizeAdmin(
                req,
                getServletContext(),
                reportService.getDatabase()
        );
        if (!auth.isAuthorized()) {
            resp.setStatus(auth.getStatusCode());
            writeJson(resp, new Document("error", auth.getErrorMessage()));
            return;
        }

        try {
            Document params = extractParams(req);

            String period = params.getString("period");
            String from = params.getString("from");
            String to = params.getString("to");
            List<String> clients = parseCsvList(params.get("client"));
            List<String> rolenames = parseCsvList(params.get("rolename"));
            int fyStartMonth = parseIntOrDefault(params.get("fyStartMonth"), 1);
            String timezone = asString(params.get("timezone"));
            int maxHoursPerSession = parseIntOrDefault(
                    params.get("maxHoursPerSession"),
                    ReportPipelineBuilder.DEFAULT_MAX_HOURS_PER_SESSION
            );
            String labelStyle = asString(params.get("labelStyle"));

            Document result = reportService.generateReport(
                    period,
                    from,
                    to,
                    clients,
                    rolenames,
                    fyStartMonth,
                    timezone,
                    maxHoursPerSession,
                    labelStyle
            );

            resp.setStatus(HttpServletResponse.SC_OK);
            writeJson(resp, result);
        } catch (IllegalArgumentException ex) {
            resp.setStatus(HttpServletResponse.SC_BAD_REQUEST);
            writeJson(resp, new Document("error", ex.getMessage()));
        } catch (Exception ex) {
            resp.setStatus(HttpServletResponse.SC_INTERNAL_SERVER_ERROR);
            writeJson(resp, new Document("error", "Failed to generate activity report"));
        }
    }

    private Document extractParams(HttpServletRequest req) throws IOException {
        Document out = new Document();

        String jsondataParam = req.getParameter("jsondata");
        if (!isBlank(jsondataParam)) {
            out.putAll(Document.parse(jsondataParam));
        } else if ("POST".equalsIgnoreCase(req.getMethod())) {
            String rawBody = readRequestBody(req);
            if (!isBlank(rawBody)) {
                String trimmed = rawBody.trim();
                if (trimmed.startsWith("{")) {
                    out.putAll(Document.parse(trimmed));
                } else if (trimmed.startsWith("jsondata=")) {
                    String encoded = trimmed.substring("jsondata=".length());
                    int ampIdx = encoded.indexOf('&');
                    if (ampIdx >= 0) {
                        encoded = encoded.substring(0, ampIdx);
                    }
                    String decoded = URLDecoder.decode(encoded, StandardCharsets.UTF_8.name());
                    if (!isBlank(decoded)) {
                        out.putAll(Document.parse(decoded));
                    }
                }
            }
        }

        copyIfPresent(req, out, "period");
        copyIfPresent(req, out, "from");
        copyIfPresent(req, out, "to");
        copyIfPresent(req, out, "client");
        copyIfPresent(req, out, "rolename");
        copyIfPresent(req, out, "fyStartMonth");
        copyIfPresent(req, out, "timezone");
        copyIfPresent(req, out, "maxHoursPerSession");
        copyIfPresent(req, out, "labelStyle");

        return out;
    }

    private static void copyIfPresent(HttpServletRequest req, Document out, String key) {
        String val = req.getParameter(key);
        if (!isBlank(val)) {
            out.put(key, val.trim());
        }
    }

    private static String readRequestBody(HttpServletRequest req) throws IOException {
        StringBuilder sb = new StringBuilder();
        try (BufferedReader reader = req.getReader()) {
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line);
            }
        }
        return sb.toString();
    }

    private static List<String> parseCsvList(Object raw) {
        if (raw == null) {
            return Collections.emptyList();
        }
        if (raw instanceof List<?>) {
            return ((List<?>) raw).stream()
                    .map(String::valueOf)
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .collect(Collectors.toList());
        }
        String str = String.valueOf(raw).trim();
        if (str.isEmpty()) {
            return Collections.emptyList();
        }
        return Arrays.stream(str.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .collect(Collectors.toList());
    }

    private static int parseIntOrDefault(Object raw, int defaultValue) {
        if (raw == null) {
            return defaultValue;
        }
        if (raw instanceof Number) {
            return ((Number) raw).intValue();
        }
        try {
            return Integer.parseInt(String.valueOf(raw).trim());
        } catch (NumberFormatException ex) {
            return defaultValue;
        }
    }

    private static String asString(Object val) {
        return val == null ? null : String.valueOf(val).trim();
    }

    private static boolean isBlank(String s) {
        return s == null || s.trim().isEmpty();
    }

    private static void writeJson(HttpServletResponse resp, Document doc) throws IOException {
        try (PrintWriter writer = resp.getWriter()) {
            writer.write(doc.toJson());
            writer.flush();
        }
    }
}
