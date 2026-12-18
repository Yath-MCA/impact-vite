package co.researchpad.dashboard.report;

import org.bson.Document;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.List;

/**
 * Builds the MongoDB aggregation pipeline for /dashboard/report.
 *
 * Key guarantees:
 * 1. Filters session_start_time_iso in [from, to) plus optional client / rolename lists.
 * 2. Handles bad data safely ("0" strings, missing fields, non-date strings, end < start).
 * 3. Deduplicates overlapping tabs by first grouping on (username, session_id) with
 *    min(start) and max(end), keeps durMs > 0, and caps duration at maxHoursPerSession (default 12h).
 * 4. Computes bucket labels in $addFields using timezone and fyStartMonth (1..12) + labelStyle ("start" | "end").
 * 5. Computes whole-range distinct totals in a `totals` facet and per-bucket distinct users in `buckets`.
 */
public final class ReportPipelineBuilder {

    public static final int DEFAULT_MAX_HOURS_PER_SESSION = 12;
    public static final String DEFAULT_TIMEZONE = "UTC";
    public static final String DEFAULT_LABEL_STYLE = "start";

    private ReportPipelineBuilder() {
    }

    public static List<Document> build(
            String period,
            Date from,
            Date to,
            List<String> clients,
            List<String> rolenames,
            int fyStartMonth
    ) {
        return build(
                period,
                from,
                to,
                clients,
                rolenames,
                fyStartMonth,
                DEFAULT_TIMEZONE,
                DEFAULT_MAX_HOURS_PER_SESSION,
                DEFAULT_LABEL_STYLE
        );
    }

    public static List<Document> build(
            String period,
            Date from,
            Date to,
            List<String> clients,
            List<String> rolenames,
            int fyStartMonth,
            String timezone,
            int maxHoursPerSession,
            String labelStyle
    ) {
        String effectiveTz = (timezone == null || timezone.trim().isEmpty()) ? DEFAULT_TIMEZONE : timezone.trim();
        int effectiveMaxHours = maxHoursPerSession > 0 ? maxHoursPerSession : DEFAULT_MAX_HOURS_PER_SESSION;
        long maxSessionMs = (long) effectiveMaxHours * 60L * 60L * 1000L;
        String effectiveLabelStyle = "end".equalsIgnoreCase(labelStyle) ? "end" : DEFAULT_LABEL_STYLE;

        List<Document> pipeline = new ArrayList<>();

        // 1. $match on session_start_time_iso in [from, to) + optional client/rolename filters
        Document matchCriteria = new Document("session_start_time_iso",
                new Document("$gte", from).append("$lt", to));

        if (clients != null && !clients.isEmpty()) {
            matchCriteria.append("client", new Document("$in", clients));
        }
        if (rolenames != null && !rolenames.isEmpty()) {
            matchCriteria.append("rolename", new Document("$in", rolenames));
        }
        pipeline.add(new Document("$match", matchCriteria));

        // 2. Coerce timestamps safely ("0" / missing / bad strings -> null)
        //    endTs = session_end_time_iso if BSON date, else last_saved_time_iso
        Document startTsExpr = coerceDateExpr("$session_start_time_iso");
        Document endDateOnlyExpr = new Document("$cond", Arrays.asList(
                new Document("$eq", Arrays.asList(new Document("$type", "$session_end_time_iso"), "date")),
                "$session_end_time_iso",
                null
        ));
        Document lastSavedExpr = coerceDateExpr("$last_saved_time_iso");
        Document endTsExpr = new Document("$ifNull", Arrays.asList(endDateOnlyExpr, lastSavedExpr));

        Document cleanStringClient = cleanLabelExpr("$client", "Unknown");
        Document cleanStringRole = cleanLabelExpr("$rolename", "Unassigned");
        Document cleanUsername = cleanLabelExpr("$username", "");
        Document cleanDocId = cleanLabelExpr("$docid", "");
        Document cleanSessionId = new Document("$cond", Arrays.asList(
                new Document("$in", Arrays.asList("$session_id", Arrays.asList(null, "", "0", 0))),
                new Document("$toString", "$_id"),
                new Document("$toString", "$session_id")
        ));

        pipeline.add(new Document("$addFields", new Document()
                .append("_startTs", startTsExpr)
                .append("_endTs", endTsExpr)
                .append("_client", cleanStringClient)
                .append("_rolename", cleanStringRole)
                .append("_username", cleanUsername)
                .append("_docid", cleanDocId)
                .append("_sessionKey", cleanSessionId)
        ));

        // Drop rows without valid username or timestamps
        pipeline.add(new Document("$match", new Document()
                .append("_startTs", new Document("$ne", null))
                .append("_endTs", new Document("$ne", null))
                .append("_username", new Document("$ne", ""))
        ));

        // 3. Deduplicate overlapping tabs per (username, session_id) taking min start & max end
        pipeline.add(new Document("$group", new Document()
                .append("_id", new Document()
                        .append("username", "$_username")
                        .append("session_id", "$_sessionKey"))
                .append("startTs", new Document("$min", "$_startTs"))
                .append("endTs", new Document("$max", "$_endTs"))
                .append("client", new Document("$first", "$_client"))
                .append("rolename", new Document("$first", "$_rolename"))
                .append("docid", new Document("$first", "$_docid"))
        ));

        // 4. Compute durMs = endTs - startTs; keep durMs > 0 and cap at maxSessionMs
        pipeline.add(new Document("$addFields", new Document()
                .append("rawDurMs", new Document("$subtract", Arrays.asList("$endTs", "$startTs")))
        ));

        pipeline.add(new Document("$match", new Document("rawDurMs", new Document("$gt", 0L))));

        pipeline.add(new Document("$addFields", new Document()
                .append("durMs", new Document("$min", Arrays.asList("$rawDurMs", maxSessionMs)))
        ));

        // 5. Compute bucket label from startTs using timezone, fyStartMonth & labelStyle in $addFields
        pipeline.add(new Document("$addFields", new Document()
                .append("bucket", buildBucketLabelExpr("$startTs", period, fyStartMonth, effectiveTz, effectiveLabelStyle))
        ));

        // 6. $facet for totals (whole range), buckets (per-bucket distinct users), byClient, byRole, byClientRole
        Document hoursCalc = roundHoursExpr(new Document("$sum", "$durMs"));

        List<Document> totalsPipeline = Arrays.asList(
                new Document("$group", new Document()
                        .append("_id", null)
                        .append("_users", new Document("$addToSet", "$_id.username"))
                        .append("_sessions", new Document("$addToSet", "$_id.session_id"))
                        .append("_docs", new Document("$addToSet", "$docid"))
                        .append("durMs", new Document("$sum", "$durMs"))),
                new Document("$project", new Document()
                        .append("_id", 0)
                        .append("users", new Document("$size", "$_users"))
                        .append("sessions", new Document("$size", "$_sessions"))
                        .append("docs", nonEmptySetSizeExpr("$_docs"))
                        .append("hours", roundHoursExpr("$durMs")))
        );

        List<Document> bucketsPipeline = Arrays.asList(
                new Document("$group", new Document()
                        .append("_id", "$bucket")
                        .append("_users", new Document("$addToSet", "$_id.username"))
                        .append("_sessions", new Document("$addToSet", "$_id.session_id"))
                        .append("_docs", new Document("$addToSet", "$docid"))
                        .append("durMs", new Document("$sum", "$durMs"))),
                new Document("$project", new Document()
                        .append("_id", 0)
                        .append("label", "$_id")
                        .append("users", new Document("$size", "$_users"))
                        .append("sessions", new Document("$size", "$_sessions"))
                        .append("docs", nonEmptySetSizeExpr("$_docs"))
                        .append("hours", roundHoursExpr("$durMs"))),
                new Document("$sort", new Document("label", 1))
        );

        List<Document> byClientPipeline = Arrays.asList(
                new Document("$group", new Document()
                        .append("_id", new Document("bucket", "$bucket").append("client", "$client"))
                        .append("_users", new Document("$addToSet", "$_id.username"))
                        .append("_sessions", new Document("$addToSet", "$_id.session_id"))
                        .append("_docs", new Document("$addToSet", "$docid"))
                        .append("hours", hoursCalc)),
                new Document("$project", new Document()
                        .append("_id", 0)
                        .append("bucket", "$_id.bucket")
                        .append("client", "$_id.client")
                        .append("users", new Document("$size", "$_users"))
                        .append("sessions", new Document("$size", "$_sessions"))
                        .append("docs", nonEmptySetSizeExpr("$_docs"))
                        .append("hours", "$hours")),
                new Document("$sort", new Document("bucket", 1).append("hours", -1))
        );

        List<Document> byRolePipeline = Arrays.asList(
                new Document("$group", new Document()
                        .append("_id", new Document("bucket", "$bucket").append("rolename", "$rolename"))
                        .append("_users", new Document("$addToSet", "$_id.username"))
                        .append("_sessions", new Document("$addToSet", "$_id.session_id"))
                        .append("_docs", new Document("$addToSet", "$docid"))
                        .append("hours", hoursCalc)),
                new Document("$project", new Document()
                        .append("_id", 0)
                        .append("bucket", "$_id.bucket")
                        .append("rolename", "$_id.rolename")
                        .append("users", new Document("$size", "$_users"))
                        .append("sessions", new Document("$size", "$_sessions"))
                        .append("docs", nonEmptySetSizeExpr("$_docs"))
                        .append("hours", "$hours")),
                new Document("$sort", new Document("bucket", 1).append("hours", -1))
        );

        List<Document> byClientRolePipeline = Arrays.asList(
                new Document("$group", new Document()
                        .append("_id", new Document("bucket", "$bucket")
                                .append("client", "$client")
                                .append("rolename", "$rolename"))
                        .append("_users", new Document("$addToSet", "$_id.username"))
                        .append("_sessions", new Document("$addToSet", "$_id.session_id"))
                        .append("_docs", new Document("$addToSet", "$docid"))
                        .append("hours", hoursCalc)),
                new Document("$project", new Document()
                        .append("_id", 0)
                        .append("bucket", "$_id.bucket")
                        .append("client", "$_id.client")
                        .append("rolename", "$_id.rolename")
                        .append("users", new Document("$size", "$_users"))
                        .append("sessions", new Document("$size", "$_sessions"))
                        .append("docs", nonEmptySetSizeExpr("$_docs"))
                        .append("hours", "$hours")),
                new Document("$sort", new Document("bucket", 1).append("hours", -1))
        );

        pipeline.add(new Document("$facet", new Document()
                .append("totals", totalsPipeline)
                .append("buckets", bucketsPipeline)
                .append("byClient", byClientPipeline)
                .append("byRole", byRolePipeline)
                .append("byClientRole", byClientRolePipeline)
        ));

        return pipeline;
    }

    /**
     * Converts a field that may be a BSON Date, ISO string, or "0"/null into a BSON Date or null.
     */
    public static Document coerceDateExpr(String fieldRef) {
        return new Document("$switch", new Document()
                .append("branches", Arrays.asList(
                        new Document()
                                .append("case", new Document("$eq", Arrays.asList(new Document("$type", fieldRef), "date")))
                                .append("then", fieldRef),
                        new Document()
                                .append("case", new Document("$and", Arrays.asList(
                                        new Document("$eq", Arrays.asList(new Document("$type", fieldRef), "string")),
                                        new Document("$not", Collections.singletonList(
                                                new Document("$in", Arrays.asList(fieldRef, Arrays.asList("", "0", "null")))
                                        ))
                                )))
                                .append("then", new Document("$dateFromString", new Document()
                                        .append("dateString", fieldRef)
                                        .append("onError", null)
                                        .append("onNull", null)))
                ))
                .append("default", null));
    }

    public static Document cleanLabelExpr(String fieldRef, String fallback) {
        return new Document("$let", new Document()
                .append("vars", new Document("trimmed", new Document("$trim", new Document("input",
                        new Document("$ifNull", Arrays.asList(fieldRef, ""))))))
                .append("in", new Document("$cond", Arrays.asList(
                        new Document("$in", Arrays.asList("$$trimmed", Arrays.asList("", "0"))),
                        fallback,
                        "$$trimmed"
                ))));
    }

    private static Document buildBucketLabelExpr(
            String dateRef,
            String period,
            int fyStartMonth,
            String timezone,
            String labelStyle
    ) {
        if ("month".equals(period)) {
            return new Document("$dateToString", new Document()
                    .append("format", "%Y-%m")
                    .append("date", dateRef)
                    .append("timezone", timezone));
        }

        Document yearExpr = new Document("$year", new Document("date", dateRef).append("timezone", timezone));
        Document monthExpr = new Document("$month", new Document("date", dateRef).append("timezone", timezone));

        Document fyYearExpr;
        if (fyStartMonth == 1) {
            fyYearExpr = yearExpr;
        } else if ("end".equals(labelStyle)) {
            fyYearExpr = new Document("$cond", Arrays.asList(
                    new Document("$gte", Arrays.asList(monthExpr, fyStartMonth)),
                    new Document("$add", Arrays.asList(yearExpr, 1)),
                    yearExpr
            ));
        } else {
            fyYearExpr = new Document("$cond", Arrays.asList(
                    new Document("$gte", Arrays.asList(monthExpr, fyStartMonth)),
                    yearExpr,
                    new Document("$subtract", Arrays.asList(yearExpr, 1))
            ));
        }

        Document monthOffsetExpr = new Document("$mod", Arrays.asList(
                new Document("$add", Arrays.asList(
                        new Document("$subtract", Arrays.asList(monthExpr, fyStartMonth)),
                        12
                )),
                12
        ));

        int divisor = "quarter".equals(period) ? 3 : 6;
        String prefix = "quarter".equals(period) ? "-Q" : "-H";

        Document periodIndexExpr = new Document("$add", Arrays.asList(
                new Document("$floor", new Document("$divide", Arrays.asList(monthOffsetExpr, divisor))),
                1
        ));

        return new Document("$concat", Arrays.asList(
                new Document("$toString", fyYearExpr),
                prefix,
                new Document("$toString", periodIndexExpr)
        ));
    }

    private static Document roundHoursExpr(Object sumMsExpr) {
        return new Document("$round", Arrays.asList(
                new Document("$divide", Arrays.asList(sumMsExpr, 3600000.0)),
                2
        ));
    }

    public static Document nonEmptySetSizeExpr(String setRef) {
        return new Document("$size", new Document("$filter", new Document()
                .append("input", setRef)
                .append("as", "d")
                .append("cond", new Document("$and", Arrays.asList(
                        new Document("$ne", Arrays.asList("$$d", "")),
                        new Document("$ne", Arrays.asList("$$d", null))
                )))));
    }
}
