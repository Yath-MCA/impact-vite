package co.researchpad.dashboard.report;

import com.mongodb.client.MongoCollection;
import com.mongodb.client.MongoDatabase;
import org.bson.Document;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Service executing the MongoDB interval-slicing aggregation for /dashboard/peak-hours.
 */
public class PeakHoursService {

    public static final String COLLECTION_NAME = DashboardReportService.COLLECTION_NAME;

    private final MongoDatabase database;
    private final String collectionName;

    public PeakHoursService(MongoDatabase database) {
        this(database, COLLECTION_NAME);
    }

    public PeakHoursService(MongoDatabase database, String collectionName) {
        if (database == null) {
            throw new IllegalArgumentException("MongoDatabase must not be null");
        }
        this.database = database;
        this.collectionName = collectionName;
    }

    public MongoDatabase getDatabase() {
        return database;
    }

    public Document generatePeakHours(
            String rawFrom,
            String rawTo,
            List<String> clients,
            List<String> rolenames,
            String rawTimezone,
            int rawMaxHoursPerSession
    ) {
        ZoneId zoneId = DashboardReportService.resolveZoneId(rawTimezone);
        String timezone = zoneId.getId();
        int maxHoursPerSession = DashboardReportService.normalizeMaxHours(rawMaxHoursPerSession);

        Instant fromInstant = DashboardReportService.parseIsoBound(rawFrom, "from", false, zoneId);
        Instant toInstant = DashboardReportService.parseIsoBound(rawTo, "to", true, zoneId);

        if (!fromInstant.isBefore(toInstant)) {
            throw new IllegalArgumentException("'from' must be strictly earlier than 'to'");
        }

        Map<Integer, Integer> dayCounts = computeDayCounts(fromInstant, toInstant, zoneId);

        List<Document> pipeline = PeakHoursPipelineBuilder.build(
                Date.from(fromInstant),
                Date.from(toInstant),
                clients == null ? Collections.emptyList() : clients,
                rolenames == null ? Collections.emptyList() : rolenames,
                timezone,
                maxHoursPerSession
        );

        MongoCollection<Document> collection = database.getCollection(collectionName);
        List<Document> rawCells = collection.aggregate(pipeline).allowDiskUse(true).into(new ArrayList<>());

        // Build non-zero cell list dividing averages by dayCounts[weekday]
        List<Document> cells = new ArrayList<>();
        Map<String, Document> cellByKey = new HashMap<>();

        for (Document raw : rawCells) {
            int weekday = toInt(raw.get("weekday"));
            int hour = toInt(raw.get("hour"));
            if (weekday < 1 || weekday > 7 || hour < 0 || hour > 23) {
                continue;
            }
            int dayCount = Math.max(1, dayCounts.getOrDefault(weekday, 1));
            double sumUsers = toDouble(raw.get("sumDateUsers"));
            double sumSessions = toDouble(raw.get("sumDateSessions"));
            int peakUsers = toInt(raw.get("peakUsers"));
            double totalActiveHours = round2(toDouble(raw.get("totalActiveHours")));

            if (sumUsers <= 0 && peakUsers <= 0 && totalActiveHours <= 0) {
                continue;
            }

            double avgUsers = round2(sumUsers / dayCount);
            double avgSessions = round2(sumSessions / dayCount);

            Document cell = new Document()
                    .append("weekday", weekday)
                    .append("hour", hour)
                    .append("avgUsers", avgUsers)
                    .append("peakUsers", peakUsers)
                    .append("avgSessions", avgSessions)
                    .append("totalActiveHours", totalActiveHours);

            cells.add(cell);
            cellByKey.put(weekday + "_" + hour, cell);
        }

        int totalDaysInRange = 0;
        for (int w = 1; w <= 7; w += 1) {
            totalDaysInRange += dayCounts.getOrDefault(w, 0);
        }
        int effectiveTotalDays = Math.max(1, totalDaysInRange);

        // byHour (0..23)
        List<Document> byHour = new ArrayList<>(24);
        for (int h = 0; h < 24; h += 1) {
            double weightedUsersSum = 0.0;
            int maxPeak = 0;
            for (int w = 1; w <= 7; w += 1) {
                Document c = cellByKey.get(w + "_" + h);
                if (c != null) {
                    int wDays = dayCounts.getOrDefault(w, 0);
                    weightedUsersSum += toDouble(c.get("avgUsers")) * wDays;
                    maxPeak = Math.max(maxPeak, toInt(c.get("peakUsers")));
                }
            }
            byHour.add(new Document()
                    .append("hour", h)
                    .append("avgUsers", round2(weightedUsersSum / effectiveTotalDays))
                    .append("peakUsers", maxPeak));
        }

        // byWeekday (1..7)
        List<Document> byWeekday = new ArrayList<>(7);
        for (int w = 1; w <= 7; w += 1) {
            double sumAvgUsers = 0.0;
            int maxPeak = 0;
            double sumActiveHours = 0.0;
            int activeHourCount = 0;
            for (int h = 0; h < 24; h += 1) {
                Document c = cellByKey.get(w + "_" + h);
                if (c != null) {
                    sumAvgUsers += toDouble(c.get("avgUsers"));
                    maxPeak = Math.max(maxPeak, toInt(c.get("peakUsers")));
                    sumActiveHours += toDouble(c.get("totalActiveHours"));
                    activeHourCount += 1;
                }
            }
            double avgUsersWeekday = activeHourCount > 0 ? round2(sumAvgUsers / activeHourCount) : 0.0;
            byWeekday.add(new Document()
                    .append("weekday", w)
                    .append("avgUsers", avgUsersWeekday)
                    .append("peakUsers", maxPeak)
                    .append("totalActiveHours", round2(sumActiveHours)));
        }

        // topSlots: top 10 cells by avgUsers desc, peakUsers desc
        List<Document> topSlots = new ArrayList<>(cells);
        topSlots.sort(Comparator
                .comparingDouble((Document d) -> toDouble(d.get("avgUsers"))).reversed()
                .thenComparing(Comparator.comparingInt((Document d) -> toInt(d.get("peakUsers"))).reversed()));
        if (topSlots.size() > 10) {
            topSlots = new ArrayList<>(topSlots.subList(0, 10));
        }

        // quietSlots: 10 lowest cells by avgUsers among hours 0..23 within the busiest weekday range
        List<Integer> busyWeekdays = findBusiestWeekdays(byWeekday);
        List<Document> quietCandidates = new ArrayList<>();
        for (int w : busyWeekdays) {
            for (int h = 0; h < 24; h += 1) {
                Document existing = cellByKey.get(w + "_" + h);
                if (existing != null) {
                    quietCandidates.add(new Document(existing));
                } else {
                    quietCandidates.add(new Document()
                            .append("weekday", w)
                            .append("hour", h)
                            .append("avgUsers", 0.0)
                            .append("peakUsers", 0)
                            .append("avgSessions", 0.0)
                            .append("totalActiveHours", 0.0));
                }
            }
        }
        quietCandidates.sort(Comparator
                .comparingDouble((Document d) -> toDouble(d.get("avgUsers")))
                .thenComparingInt((Document d) -> toInt(d.get("weekday")))
                .thenComparingInt((Document d) -> toInt(d.get("hour"))));
        List<Document> quietSlots = quietCandidates.size() > 10
                ? new ArrayList<>(quietCandidates.subList(0, 10))
                : quietCandidates;

        Document dayCountsDoc = new Document();
        for (int w = 1; w <= 7; w += 1) {
            dayCountsDoc.append(String.valueOf(w), dayCounts.getOrDefault(w, 0));
        }

        return new Document()
                .append("from", fromInstant.toString())
                .append("to", toInstant.toString())
                .append("timezone", timezone)
                .append("maxHoursPerSession", maxHoursPerSession)
                .append("generatedAt", Instant.now().toString())
                .append("dayCounts", dayCountsDoc)
                .append("cells", cells)
                .append("byHour", byHour)
                .append("byWeekday", byWeekday)
                .append("topSlots", topSlots)
                .append("quietSlots", quietSlots);
    }

    /**
     * Counts how many calendar dates fall on each ISO weekday (1=Mon..7=Sun) in [from, to)
     * in the target timezone.
     */
    public static Map<Integer, Integer> computeDayCounts(Instant fromInstant, Instant toInstant, ZoneId zoneId) {
        Map<Integer, Integer> counts = new HashMap<>();
        for (int w = 1; w <= 7; w += 1) {
            counts.put(w, 0);
        }

        ZonedDateTime startZdt = fromInstant.atZone(zoneId);
        ZonedDateTime endZdt = toInstant.minusMillis(1).atZone(zoneId);
        LocalDate cursor = startZdt.toLocalDate();
        LocalDate lastDate = endZdt.toLocalDate();

        while (!cursor.isAfter(lastDate)) {
            int isoDay = cursor.getDayOfWeek().getValue(); // 1=Mon..7=Sun
            counts.put(isoDay, counts.getOrDefault(isoDay, 0) + 1);
            cursor = cursor.plusDays(1);
        }

        return counts;
    }

    private static List<Integer> findBusiestWeekdays(List<Document> byWeekday) {
        List<Document> sorted = new ArrayList<>(byWeekday);
        sorted.sort(Comparator.comparingDouble((Document d) -> toDouble(d.get("totalActiveHours"))).reversed());

        List<Integer> weekdays = new ArrayList<>();
        for (Document doc : sorted) {
            if (toDouble(doc.get("totalActiveHours")) > 0) {
                weekdays.add(toInt(doc.get("weekday")));
            }
            if (weekdays.size() >= 5) {
                break;
            }
        }

        if (weekdays.isEmpty()) {
            // Default to Mon..Fri when no activity exists
            for (int w = 1; w <= 5; w += 1) {
                weekdays.add(w);
            }
        }
        return weekdays;
    }

    private static int toInt(Object val) {
        return val instanceof Number ? ((Number) val).intValue() : 0;
    }

    private static double toDouble(Object val) {
        return val instanceof Number ? ((Number) val).doubleValue() : 0.0;
    }

    private static double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }
}
