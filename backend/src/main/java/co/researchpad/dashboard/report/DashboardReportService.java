package co.researchpad.dashboard.report;

import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import org.bson.Document;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Service executing the MongoDB aggregation for /dashboard/report
 * against the `linksharing` (`rlinksharing`) collection.
 */
public class DashboardReportService {

    /** Matches existing `tbl: "linksharing"` collection mapping (`rlinksharing` in Mongo). */
    public static final String COLLECTION_NAME = "linksharing";

    private final MongoDatabase database;
    private final String collectionName;

    public DashboardReportService(MongoDatabase database) {
        this(database, COLLECTION_NAME);
    }

    public DashboardReportService(MongoDatabase database, String collectionName) {
        if (database == null) {
            throw new IllegalArgumentException("MongoDatabase must not be null");
        }
        this.database = database;
        this.collectionName = collectionName;
    }

    public MongoDatabase getDatabase() {
        return database;
    }

    public Document generateReport(
            String rawPeriod,
            String rawFrom,
            String rawTo,
            List<String> clients,
            List<String> rolenames,
            int rawFyStartMonth
    ) {
        return generateReport(
                rawPeriod,
                rawFrom,
                rawTo,
                clients,
                rolenames,
                rawFyStartMonth,
                ReportPipelineBuilder.DEFAULT_TIMEZONE,
                ReportPipelineBuilder.DEFAULT_MAX_HOURS_PER_SESSION,
                ReportPipelineBuilder.DEFAULT_LABEL_STYLE
        );
    }

    public Document generateReport(
            String rawPeriod,
            String rawFrom,
            String rawTo,
            List<String> clients,
            List<String> rolenames,
            int rawFyStartMonth,
            String rawTimezone,
            int rawMaxHoursPerSession,
            String rawLabelStyle
    ) {
        String period = normalizePeriod(rawPeriod);
        int fyStartMonth = normalizeFyStartMonth(rawFyStartMonth);
        ZoneId zoneId = resolveZoneId(rawTimezone);
        String timezone = zoneId.getId();
        int maxHoursPerSession = normalizeMaxHours(rawMaxHoursPerSession);
        String labelStyle = normalizeLabelStyle(rawLabelStyle);

        Instant fromInstant = parseIsoBound(rawFrom, "from", false, zoneId);
        Instant toInstant = parseIsoBound(rawTo, "to", true, zoneId);

        if (!fromInstant.isBefore(toInstant)) {
            throw new IllegalArgumentException("'from' must be strictly earlier than 'to'");
        }

        List<Document> pipeline = ReportPipelineBuilder.build(
                period,
                Date.from(fromInstant),
                Date.from(toInstant),
                clients == null ? Collections.emptyList() : clients,
                rolenames == null ? Collections.emptyList() : rolenames,
                fyStartMonth,
                timezone,
                maxHoursPerSession,
                labelStyle
        );

        MongoCollection<Document> collection = database.getCollection(collectionName);
        Document facetResult = collection.aggregate(pipeline).allowDiskUse(true).first();
        if (facetResult == null) {
            facetResult = new Document();
        }

        List<Document> rawTotalsList = getDocList(facetResult, "totals");
        Document rawTotals = rawTotalsList.isEmpty() ? new Document() : rawTotalsList.get(0);
        Document totals = new Document()
                .append("users", toInt(rawTotals.get("users")))
                .append("sessions", toInt(rawTotals.get("sessions")))
                .append("docs", toInt(rawTotals.get("docs")))
                .append("hours", toDouble(rawTotals.get("hours")));

        List<Document> rawBuckets = getDocList(facetResult, "buckets");
        List<Document> enrichedBuckets = new ArrayList<>(rawBuckets.size());
        for (Document bucket : rawBuckets) {
            String label = bucket.getString("label");
            Instant[] bounds = computeBucketBounds(period, label, fyStartMonth, zoneId, labelStyle);
            Document item = new Document()
                    .append("label", label)
                    .append("from", bounds[0].toString())
                    .append("to", bounds[1].toString())
                    .append("users", toInt(bucket.get("users")))
                    .append("sessions", toInt(bucket.get("sessions")))
                    .append("docs", toInt(bucket.get("docs")))
                    .append("hours", toDouble(bucket.get("hours")));
            enrichedBuckets.add(item);
        }

        return new Document()
                .append("period", period)
                .append("from", fromInstant.toString())
                .append("to", toInstant.toString())
                .append("fyStartMonth", fyStartMonth)
                .append("labelStyle", labelStyle)
                .append("timezone", timezone)
                .append("maxHoursPerSession", maxHoursPerSession)
                .append("generatedAt", Instant.now().toString())
                .append("totals", totals)
                .append("buckets", enrichedBuckets)
                .append("byClient", getDocList(facetResult, "byClient"))
                .append("byRole", getDocList(facetResult, "byRole"))
                .append("byClientRole", getDocList(facetResult, "byClientRole"));
    }

    public static String normalizePeriod(String rawPeriod) {
        if (rawPeriod == null || rawPeriod.trim().isEmpty()) {
            return "quarter";
        }
        String p = rawPeriod.trim().toLowerCase(Locale.ROOT);
        if ("month".equals(p) || "quarter".equals(p) || "half".equals(p)) {
            return p;
        }
        throw new IllegalArgumentException("Invalid period: " + rawPeriod + " (expected month | quarter | half)");
    }

    public static int normalizeFyStartMonth(int fyStartMonth) {
        if (fyStartMonth < 1 || fyStartMonth > 12) {
            return 1;
        }
        return fyStartMonth;
    }

    public static int normalizeMaxHours(int maxHours) {
        if (maxHours <= 0) {
            return ReportPipelineBuilder.DEFAULT_MAX_HOURS_PER_SESSION;
        }
        return Math.min(maxHours, 168);
    }

    public static String normalizeLabelStyle(String rawLabelStyle) {
        if (rawLabelStyle == null || rawLabelStyle.trim().isEmpty()) {
            return ReportPipelineBuilder.DEFAULT_LABEL_STYLE;
        }
        String s = rawLabelStyle.trim().toLowerCase(Locale.ROOT);
        if ("start".equals(s) || "end".equals(s)) {
            return s;
        }
        return ReportPipelineBuilder.DEFAULT_LABEL_STYLE;
    }

    public static ZoneId resolveZoneId(String rawTimezone) {
        if (rawTimezone == null || rawTimezone.trim().isEmpty()) {
            return ZoneOffset.UTC;
        }
        try {
            return ZoneId.of(rawTimezone.trim());
        } catch (DateTimeException ex) {
            throw new IllegalArgumentException("Invalid timezone: " + rawTimezone);
        }
    }

    public static Instant parseIsoBound(String raw, String fieldName, boolean exclusiveEndDate, ZoneId zoneId) {
        if (raw == null || raw.trim().isEmpty()) {
            throw new IllegalArgumentException("Missing required ISO date parameter: " + fieldName);
        }
        String trimmed = raw.trim();
        try {
            return Instant.parse(trimmed);
        } catch (DateTimeParseException ignored) {
            // Fall through to YYYY-MM-DD date-only parsing
        }
        try {
            LocalDate date = LocalDate.parse(trimmed);
            LocalDate effective = exclusiveEndDate ? date.plusDays(1) : date;
            return effective.atStartOfDay(zoneId).toInstant();
        } catch (DateTimeParseException ex) {
            throw new IllegalArgumentException("Invalid ISO date for '" + fieldName + "': " + raw);
        }
    }

    /**
     * Resolves inclusive `from` and exclusive `to` ISO bounds for a bucket label.
     * Supports "YYYY-MM" (month), "YYYY-Qn" (quarter), and "YYYY-Hn" (half).
     */
    public static Instant[] computeBucketBounds(
            String period,
            String label,
            int fyStartMonth,
            ZoneId zoneId,
            String labelStyle
    ) {
        if (label == null || !label.contains("-")) {
            return new Instant[]{Instant.EPOCH, Instant.EPOCH};
        }
        String[] parts = label.split("-");
        int year = Integer.parseInt(parts[0]);

        if ("month".equals(period)) {
            int month = Integer.parseInt(parts[1]);
            YearMonth ym = YearMonth.of(year, month);
            Instant start = ym.atDay(1).atStartOfDay(zoneId).toInstant();
            Instant end = ym.plusMonths(1).atDay(1).atStartOfDay(zoneId).toInstant();
            return new Instant[]{start, end};
        }

        int fyStartYear = (fyStartMonth > 1 && "end".equals(labelStyle)) ? year - 1 : year;

        if ("quarter".equals(period)) {
            int q = Integer.parseInt(parts[1].substring(1));
            int startOffset = (q - 1) * 3;
            YearMonth startYm = YearMonth.of(fyStartYear, fyStartMonth).plusMonths(startOffset);
            YearMonth endYm = startYm.plusMonths(3);
            return new Instant[]{
                    startYm.atDay(1).atStartOfDay(zoneId).toInstant(),
                    endYm.atDay(1).atStartOfDay(zoneId).toInstant()
            };
        }

        // half
        int h = Integer.parseInt(parts[1].substring(1));
        int startOffset = (h - 1) * 6;
        YearMonth startYm = YearMonth.of(fyStartYear, fyStartMonth).plusMonths(startOffset);
        YearMonth endYm = startYm.plusMonths(6);
        return new Instant[]{
                startYm.atDay(1).atStartOfDay(zoneId).toInstant(),
                endYm.atDay(1).atStartOfDay(zoneId).toInstant()
        };
    }

    @SuppressWarnings("unchecked")
    private static List<Document> getDocList(Document parent, String key) {
        Object val = parent.get(key);
        if (val instanceof List<?>) {
            return (List<Document>) val;
        }
        return Collections.emptyList();
    }

    private static int toInt(Object val) {
        return val instanceof Number ? ((Number) val).intValue() : 0;
    }

    private static double toDouble(Object val) {
        return val instanceof Number ? ((Number) val).doubleValue() : 0.0;
    }
}
