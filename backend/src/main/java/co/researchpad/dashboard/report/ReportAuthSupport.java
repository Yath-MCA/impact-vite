package co.researchpad.dashboard.report;

import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import org.bson.Document;

import javax.servlet.ServletContext;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * Shared authentication and admin authorization helper for dashboard report servlets
 * (`/dashboard/report` and `/dashboard/peak-hours`).
 *
 * Security model:
 * - Validates `appkey` and `apikey` headers (`401 Unauthorized` if missing/invalid).
 * - Resolves admin privileges strictly on the server by looking up the user document
 *   in MongoDB `user` collection using the `apikey` header (`403 Forbidden` if not found
 *   or not an admin). Never trusts client-supplied role or userId headers/params.
 */
public final class ReportAuthSupport {

    private static final Set<String> DEFAULT_ADMIN_USER_IDS = new HashSet<>(Arrays.asList(
            "sivakumars",
            "yasar.mohideen",
            "durairajan.gnanam"
    ));

    private ReportAuthSupport() {
    }

    public static final class AuthResult {
        private final boolean authorized;
        private final int statusCode;
        private final String errorMessage;

        private AuthResult(boolean authorized, int statusCode, String errorMessage) {
            this.authorized = authorized;
            this.statusCode = statusCode;
            this.errorMessage = errorMessage;
        }

        public static AuthResult ok() {
            return new AuthResult(true, HttpServletResponse.SC_OK, null);
        }

        public static AuthResult fail(int statusCode, String errorMessage) {
            return new AuthResult(false, statusCode, errorMessage);
        }

        public boolean isAuthorized() {
            return authorized;
        }

        public int getStatusCode() {
            return statusCode;
        }

        public String getErrorMessage() {
            return errorMessage;
        }
    }

    public static AuthResult authorizeAdmin(
            HttpServletRequest req,
            ServletContext servletContext,
            MongoDatabase database
    ) {
        String appKey = req.getHeader("appkey");
        String apiKey = req.getHeader("apikey");
        if (isBlank(appKey) || isBlank(apiKey)) {
            return AuthResult.fail(
                    HttpServletResponse.SC_UNAUTHORIZED,
                    "Unauthorized: missing appkey or apikey header"
            );
        }

        if (servletContext != null) {
            String expectedAppKey = servletContext.getInitParameter("APP_KEY");
            if (!isBlank(expectedAppKey) && !expectedAppKey.trim().equals(appKey.trim())) {
                return AuthResult.fail(
                        HttpServletResponse.SC_UNAUTHORIZED,
                        "Unauthorized: invalid appkey"
                );
            }
        }

        if (isAdminByApiKey(servletContext, database, apiKey.trim())) {
            return AuthResult.ok();
        }

        return AuthResult.fail(
                HttpServletResponse.SC_FORBIDDEN,
                "Forbidden: admin role required for activity reports"
        );
    }

    private static boolean isAdminByApiKey(
            ServletContext servletContext,
            MongoDatabase database,
            String apiKey
    ) {
        if (database == null || isBlank(apiKey)) {
            return false;
        }

        MongoCollection<Document> userCollection = database.getCollection("user");
        Document userDoc = userCollection.find(new Document("apikey", apiKey)).first();
        if (userDoc == null) {
            return false;
        }

        return isAdminDocument(userDoc, servletContext);
    }

    public static boolean isAdminDocument(Document userDoc, ServletContext servletContext) {
        if (userDoc == null) {
            return false;
        }

        Object isAdminFlag = userDoc.get("isAdmin");
        if (Boolean.TRUE.equals(isAdminFlag) || "true".equalsIgnoreCase(String.valueOf(isAdminFlag))) {
            return true;
        }

        Object pos = userDoc.get("pos");
        if (pos instanceof Number && ((Number) pos).intValue() == 10) {
            return true;
        }
        if ("10".equals(String.valueOf(pos).trim())) {
            return true;
        }

        String workflowRole = firstNonBlank(
                asString(userDoc.get("_workflow_role")),
                asString(userDoc.get("workflow_role")),
                null
        );
        if ("superadmin".equalsIgnoreCase(workflowRole)) {
            return true;
        }

        String role = asString(userDoc.get("role"));
        if ("Admin".equalsIgnoreCase(role) || "superadmin".equalsIgnoreCase(role)) {
            return true;
        }

        String userId = firstNonBlank(
                asString(userDoc.get("userId")),
                asString(userDoc.get("_id")),
                asString(userDoc.get("userid"))
        );
        return !isBlank(userId) && isConfiguredAdminId(userId, servletContext);
    }

    private static boolean isConfiguredAdminId(String userId, ServletContext servletContext) {
        String trimmed = userId.trim();
        if (DEFAULT_ADMIN_USER_IDS.contains(trimmed)) {
            return true;
        }
        if (servletContext != null) {
            String extraAdmins = servletContext.getInitParameter("ADMIN_USER_IDS");
            if (!isBlank(extraAdmins)) {
                String[] parts = extraAdmins.split(",");
                for (String part : parts) {
                    if (trimmed.equals(part.trim())) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    private static String firstNonBlank(String a, String b, String c) {
        if (!isBlank(a)) {
            return a.trim();
        }
        if (!isBlank(b)) {
            return b.trim();
        }
        if (!isBlank(c)) {
            return c.trim();
        }
        return null;
    }

    private static String asString(Object val) {
        return val == null ? null : String.valueOf(val).trim();
    }

    private static boolean isBlank(String s) {
        return s == null || s.trim().isEmpty();
    }
}
