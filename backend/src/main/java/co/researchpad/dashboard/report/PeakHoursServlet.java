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
 * Servlet exposing GET/POST /dashboard/peak-hours (admin-only).
 * Reuses the same auth headers (`appkey`, `apikey`, admin role check) as /dashboard/report.
 */
@WebServlet(name = "PeakHoursServlet", urlPatterns = {"/dashboard/peak-hours"})
public class PeakHoursServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;
    private transient PeakHoursService peakHoursService;

    @Override
    public void init() throws ServletException {
        super.init();
        Object dbAttr = getServletContext().getAttribute("mongoDatabase");
        if (dbAttr instanceof MongoDatabase) {
            this.peakHoursService = new PeakHoursService((MongoDatabase) dbAttr);
        }
    }

    /** Visible for dependency injection in tests or custom bootstrapper. */
    public void setPeakHoursService(PeakHoursService peakHoursService) {
        this.peakHoursService = peakHoursService;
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

        if (peakHoursService == null) {
            resp.setStatus(HttpServletResponse.SC_INTERNAL_SERVER_ERROR);
            writeJson(resp, new Document("error", "Peak hours service not initialized (mongoDatabase missing)"));
            return;
        }

        ReportAuthSupport.AuthResult auth = ReportAuthSupport.authorizeAdmin(
                req,
                getServletContext(),
                peakHoursService.getDatabase()
        );
        if (!auth.isAuthorized()) {
            resp.setStatus(auth.getStatusCode());
            writeJson(resp, new Document("error", auth.getErrorMessage()));
            return;
        }

        try {
            Document params = extractParams(req);

            String from = params.getString("from");
            String to = params.getString("to");
            List<String> clients = parseCsvList(params.get("client"));
            List<String> rolenames = parseCsvList(params.get("rolename"));
            String timezone = asString(params.get("timezone"));
            int maxHoursPerSession = parseIntOrDefault(
                    params.get("maxHoursPerSession"),
                    PeakHoursPipelineBuilder.DEFAULT_MAX_HOURS_PER_SESSION
            );

            Document result = peakHoursService.generatePeakHours(
                    from,
                    to,
                    clients,
                    rolenames,
                    timezone,
                    maxHoursPerSession
            );

            resp.setStatus(HttpServletResponse.SC_OK);
            writeJson(resp, result);
        } catch (IllegalArgumentException ex) {
            resp.setStatus(HttpServletResponse.SC_BAD_REQUEST);
            writeJson(resp, new Document("error", ex.getMessage()));
        } catch (Exception ex) {
            resp.setStatus(HttpServletResponse.SC_INTERNAL_SERVER_ERROR);
            writeJson(resp, new Document("error", "Failed to generate peak hours report"));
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

        copyIfPresent(req, out, "from");
        copyIfPresent(req, out, "to");
        copyIfPresent(req, out, "client");
        copyIfPresent(req, out, "rolename");
        copyIfPresent(req, out, "timezone");
        copyIfPresent(req, out, "maxHoursPerSession");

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
