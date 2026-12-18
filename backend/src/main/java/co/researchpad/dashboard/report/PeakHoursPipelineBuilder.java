package co.researchpad.dashboard.report;

import org.bson.Document;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.List;

/**
 * Builds the MongoDB aggregation pipeline for /dashboard/peak-hours.
 *
 * Pipeline steps:
 * 1. $match session_start_time_iso in [from, to) + optional client/rolename lists.
 * 2. Coerce start/end timestamps safely ("0" / missing / invalid -> null).
 *    endTs = session_end_time_iso if BSON date, else last_saved_time_iso.
 *    Skip end <= start, cap duration at maxHoursPerSession (default 12h).
 * 3. Collapse overlapping tabs first: group by (username, session_id) with $min start & $max end,
 *    then re-apply the duration cap (end = min(end, start + capMs)).
 * 4. Split each interval into hourly slices in the given IANA timezone:
 *    - truncate start to hour in timezone ($dateTrunc)
 *    - compute sliceCount = min(maxHoursPerSession + 1, ceil((end - truncatedStart) / 3600000))
 *    - $range [0, sliceCount] + $unwind
 *    - compute sliceStart, sliceEnd, and minutesActive overlap (> 0).
 * 5. Per slice derive { date (YYYY-MM-DD in timezone), weekday (1=Mon..7=Sun), hour (0..23) }.
 * 6. Step A: group by (date, weekday, hour) -> distinct users ($addToSet -> $size),
 *            distinct sessions, summed minutesActive.
 *    Step B: group by (weekday, hour) -> sumDateUsers, peakUsers ($max),
 *            sumDateSessions, totalActiveHours, occurrences (distinct dates with activity).
 */
public final class PeakHoursPipelineBuilder {

    public static final int DEFAULT_MAX_HOURS_PER_SESSION = ReportPipelineBuilder.DEFAULT_MAX_HOURS_PER_SESSION;
    public static final String DEFAULT_TIMEZONE = ReportPipelineBuilder.DEFAULT_TIMEZONE;
    public static final long HOUR_MS = 3600000L;

    private PeakHoursPipelineBuilder() {
    }

    public static List<Document> build(
            Date from,
            Date to,
            List<String> clients,
            List<String> rolenames,
            String timezone,
            int maxHoursPerSession
    ) {
        String effectiveTz = (timezone == null || timezone.trim().isEmpty())
                ? DEFAULT_TIMEZONE
                : timezone.trim();
        int effectiveMaxHours = maxHoursPerSession > 0
                ? Math.min(maxHoursPerSession, 168)
                : DEFAULT_MAX_HOURS_PER_SESSION;
        long capMs = (long) effectiveMaxHours * HOUR_MS;
        int maxSlicesGuard = effectiveMaxHours + 1; // <= 13 slices for default 12h cap

        List<Document> pipeline = new ArrayList<>();

        // 1. $match on session_start_time_iso in [from, to) + optional client/rolename
        Document matchCriteria = new Document("session_start_time_iso",
                new Document("$gte", from).append("$lt", to));
        if (clients != null && !clients.isEmpty()) {
            matchCriteria.append("client", new Document("$in", clients));
        }
        if (rolenames != null && !rolenames.isEmpty()) {
            matchCriteria.append("rolename", new Document("$in", rolenames));
        }
        pipeline.add(new Document("$match", matchCriteria));

        // 2. Coerce timestamps & clean identifiers
        Document startTsExpr = ReportPipelineBuilder.coerceDateExpr("$session_start_time_iso");
        Document endDateOnlyExpr = new Document("$cond", Arrays.asList(
                new Document("$eq", Arrays.asList(new Document("$type", "$session_end_time_iso"), "date")),
                "$session_end_time_iso",
                null
        ));
        Document lastSavedExpr = ReportPipelineBuilder.coerceDateExpr("$last_saved_time_iso");
        Document endTsExpr = new Document("$ifNull", Arrays.asList(endDateOnlyExpr, lastSavedExpr));

        Document cleanUsername = ReportPipelineBuilder.cleanLabelExpr("$username", "");
        Document cleanSessionId = new Document("$cond", Arrays.asList(
                new Document("$in", Arrays.asList("$session_id", Arrays.asList(null, "", "0", 0))),
                new Document("$toString", "$_id"),
                new Document("$toString", "$session_id")
        ));

        pipeline.add(new Document("$addFields", new Document()
                .append("_startTs", startTsExpr)
                .append("_endTs", endTsExpr)
                .append("_username", cleanUsername)
                .append("_sessionKey", cleanSessionId)
        ));

        pipeline.add(new Document("$match", new Document()
                .append("_startTs", new Document("$ne", null))
                .append("_endTs", new Document("$ne", null))
                .append("_username", new Document("$ne", ""))
        ));

        // Skip rows where end <= start and cap individual tab duration
        pipeline.add(new Document("$addFields", new Document()
                .append("_rawDurMs", new Document("$subtract", Arrays.asList("$_endTs", "$_startTs")))
        ));
        pipeline.add(new Document("$match", new Document("_rawDurMs", new Document("$gt", 0L))));
        pipeline.add(new Document("$addFields", new Document()
                .append("_cappedEndTs", new Document("$min", Arrays.asList(
                        "$_endTs",
                        new Document("$add", Arrays.asList("$_startTs", capMs))
                )))
        ));

        // 3. Collapse tabs first: group by (username, session_id) taking min start & max end
        pipeline.add(new Document("$group", new Document()
                .append("_id", new Document()
                        .append("username", "$_username")
                        .append("session_id", "$_sessionKey"))
                .append("startTs", new Document("$min", "$_startTs"))
                .append("endTs", new Document("$max", "$_cappedEndTs"))
        ));

        // Re-apply duration check and cap after tab merge
        pipeline.add(new Document("$addFields", new Document()
                .append("endTs", new Document("$min", Arrays.asList(
                        "$endTs",
                        new Document("$add", Arrays.asList("$startTs", capMs))
                )))
        ));
        pipeline.add(new Document("$match", new Document("$expr",
                new Document("$gt", Arrays.asList("$endTs", "$startTs")))));

        // 4. Split each interval into hourly slices using $dateTrunc + $range
        Document truncStartExpr = new Document("$dateTrunc", new Document()
                .append("date", "$startTs")
                .append("unit", "hour")
                .append("timezone", effectiveTz));

        pipeline.add(new Document("$addFields", new Document("truncStart", truncStartExpr)));

        Document spanHoursExpr = new Document("$ceil", new Document("$divide", Arrays.asList(
                new Document("$subtract", Arrays.asList("$endTs", "$truncStart")),
                (double) HOUR_MS
        )));

        Document sliceCountExpr = new Document("$min", Arrays.asList(
                maxSlicesGuard,
                new Document("$max", Arrays.asList(1, spanHoursExpr))
        ));

        pipeline.add(new Document("$addFields", new Document("sliceOffsets",
                new Document("$range", Arrays.asList(0, sliceCountExpr)))));
        pipeline.add(new Document("$unwind", "$sliceOffsets"));

        Document slotStartExpr = new Document("$add", Arrays.asList(
                "$truncStart",
                new Document("$multiply", Arrays.asList("$sliceOffsets", HOUR_MS))
        ));
        Document slotEndExpr = new Document("$add", Arrays.asList("$slotStart", HOUR_MS));

        pipeline.add(new Document("$addFields", new Document("slotStart", slotStartExpr)));
        pipeline.add(new Document("$addFields", new Document("slotEnd", slotEndExpr)));

        Document overlapStartExpr = new Document("$max", Arrays.asList("$startTs", "$slotStart"));
        Document overlapEndExpr = new Document("$min", Arrays.asList("$endTs", "$slotEnd"));
        Document minutesActiveExpr = new Document("$divide", Arrays.asList(
                new Document("$subtract", Arrays.asList(overlapEndExpr, overlapStartExpr)),
                60000.0
        ));

        pipeline.add(new Document("$addFields", new Document("minutesActive", minutesActiveExpr)));
        pipeline.add(new Document("$match", new Document("minutesActive", new Document("$gt", 0.0))));

        // 5. Derive { date (yyyy-mm-dd), weekday (1=Mon..7=Sun), hour (0..23) } in timezone
        pipeline.add(new Document("$addFields", new Document()
                .append("date", new Document("$dateToString", new Document()
                        .append("format", "%Y-%m-%d")
                        .append("date", "$slotStart")
                        .append("timezone", effectiveTz)))
                .append("weekday", new Document("$isoDayOfWeek", new Document()
                        .append("date", "$slotStart")
                        .append("timezone", effectiveTz)))
                .append("hour", new Document("$hour", new Document()
                        .append("date", "$slotStart")
                        .append("timezone", effectiveTz)))
        ));

        // 6. Step A: group by (date, weekday, hour)
        pipeline.add(new Document("$group", new Document()
                .append("_id", new Document()
                        .append("date", "$date")
                        .append("weekday", "$weekday")
                        .append("hour", "$hour"))
                .append("usersSet", new Document("$addToSet", "$_id.username"))
                .append("sessionsSet", new Document("$addToSet", "$_id.session_id"))
                .append("minutesActive", new Document("$sum", "$minutesActive"))
        ));

        pipeline.add(new Document("$project", new Document()
                .append("_id", 0)
                .append("date", "$_id.date")
                .append("weekday", "$_id.weekday")
                .append("hour", "$_id.hour")
                .append("users", new Document("$size", "$usersSet"))
                .append("sessions", new Document("$size", "$sessionsSet"))
                .append("minutesActive", "$minutesActive")
        ));

        // Step B: group by (weekday, hour)
        pipeline.add(new Document("$group", new Document()
                .append("_id", new Document()
                        .append("weekday", "$weekday")
                        .append("hour", "$hour"))
                .append("sumDateUsers", new Document("$sum", "$users"))
                .append("peakUsers", new Document("$max", "$users"))
                .append("sumDateSessions", new Document("$sum", "$sessions"))
                .append("totalMinutes", new Document("$sum", "$minutesActive"))
                .append("occurrences", new Document("$sum", 1))
        ));

        pipeline.add(new Document("$project", new Document()
                .append("_id", 0)
                .append("weekday", "$_id.weekday")
                .append("hour", "$_id.hour")
                .append("sumDateUsers", "$sumDateUsers")
                .append("peakUsers", "$peakUsers")
                .append("sumDateSessions", "$sumDateSessions")
                .append("totalActiveHours", new Document("$round", Arrays.asList(
                        new Document("$divide", Arrays.asList("$totalMinutes", 60.0)),
                        2
                )))
                .append("occurrences", "$occurrences")
        ));

        pipeline.add(new Document("$sort", new Document("weekday", 1).append("hour", 1)));

        return pipeline;
    }
}
