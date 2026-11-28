package com.planmini.mpp;

import org.mpxj.ConstraintType;
import org.mpxj.DayType;
import org.mpxj.Duration;
import org.mpxj.ProjectCalendar;
import org.mpxj.ProjectCalendarException;
import org.mpxj.ProjectFile;
import org.mpxj.ProjectProperties;
import org.mpxj.Relation;
import org.mpxj.RelationType;
import org.mpxj.ResourceAssignment;
import org.mpxj.Task;
import org.mpxj.TimeUnit;
import org.mpxj.reader.UniversalProjectReader;

import java.io.ByteArrayInputStream;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * MPXJ ProjectFile → PlanMiniFile JSON 映射（D-80）。
 *
 * 字段映射（docs/本地文件导入方案.md 第 3 节口径）：
 * name / Duration→工作日（四舍五入带警告）/ OutlineLevel→父子树（1 级为根）
 * / Milestone→type=milestone+duration=0 / Predecessors→dependencies（FS/SS/FF/SF 直映
 * + lag 工作日换算）/ ConstraintType→ASAP/SNET/MSO/FNET（ALAP/FNLT/MFO 映射并警告，
 * 对齐 D-35）/ PercentComplete→progress / 项目日历→workdays+holidays。
 * 资源/成本/基线不支持 → importReport.ignored/warnings，不静默丢失。
 */
final class PlanMiniMapper {

    /** 解析失败（含根因 detail） */
    static final class ParseException extends RuntimeException {
        ParseException(String message, Throwable cause) {
            super(message, cause);
        }
    }

    /** 单条警告 */
    record ReportWarning(String code, String message, String source) {
    }

    /** 转换结果：PlanMiniFile JSON 文本 */
    record ConversionResult(String json, String mpxjVersion) {
    }

    private static final DateTimeFormatter ISO_DATE = DateTimeFormatter.ofPattern("yyyy-MM-dd");
    private static final String DEFAULT_FALLBACK_START = "2026-01-05";

    private final List<ReportWarning> warnings = new ArrayList<>();
    private final Set<String> warnedCodes = new HashSet<>();
    private final List<String> ignored = new ArrayList<>();
    private final Map<String, Integer> orderByKey = new HashMap<>();
    private double hoursPerDay = 8d;

    private PlanMiniMapper() {
        // 静态入口
    }

    static ConversionResult convert(byte[] mppBytes) {
        return new PlanMiniMapper().run(mppBytes);
    }

    private ConversionResult run(byte[] mppBytes) {
        ProjectFile file;
        try {
            file = new UniversalProjectReader().read(new ByteArrayInputStream(mppBytes));
        } catch (Exception error) {
            throw new ParseException("MPXJ 解析 .mpp 失败：" + rootMessage(error), error);
        }
        if (file == null) {
            throw new ParseException("MPXJ 无法识别该文件格式（不是有效的 MS Project 文件）", null);
        }
        String mpxjVersion = detectMpxjVersion();
        ProjectCalendar calendar = detectCalendar(file);
        if (calendar != null) {
            hoursPerDay = hoursPerDayOf(calendar);
        }
        StringBuilder projectJson = buildProjectJson(file, calendar);
        StringBuilder out = new StringBuilder(4096);
        out.append("{\"format\":\"planmini\",\"formatVersion\":1,");
        out.append("\"exportedAt\":").append(Json.str(java.time.Instant.now().toString())).append(',');
        out.append("\"project\":").append(projectJson).append(',');
        out.append("\"importReport\":").append(buildReportJson(file, mpxjVersion));
        out.append('}');
        return new ConversionResult(out.toString(), mpxjVersion);
    }

    // ---------- 项目与任务 ----------

    private StringBuilder buildProjectJson(ProjectFile file, ProjectCalendar calendar) {
        List<Task> tasks = file.getTasks();

        // 1) 父子树：stack[level-1] = 当前层最近一个 sourceKey（OutlineLevel 1 级为根）
        Map<Integer, String> stack = new HashMap<>();
        List<String> keys = new ArrayList<>();
        Map<String, Task> taskByKey = new HashMap<>();
        Map<String, String> parentByKey = new HashMap<>();
        Map<String, Integer> siblingCounter = new HashMap<>();
        for (Task task : tasks) {
            if (task == null || task.getNull()) {
                warnOnce("NULL_TASK_SKIPPED", "跳过空任务行（MS Project 占位行）", null);
                continue;
            }
            int level = task.getOutlineLevel() == null ? 1 : Math.max(1, task.getOutlineLevel());
            String key = keyOf(task);
            String parent = level > 1 ? stack.get(level - 1) : null;
            stack.put(level, key);
            stack.keySet().removeIf(k -> k > level);
            int order = parent == null ? 0 : siblingCounter.merge(parent, 1, Integer::sum) - 1;
            parentByKey.put(key, parent);
            orderByKey.put(key, order);
            taskByKey.put(key, task);
            keys.add(key);
        }

        // 2) 任务 JSON（summary=有子任务：工期置 0、约束清 ASAP）
        Set<String> summaryKeys = new HashSet<>();
        for (String parent : parentByKey.values()) {
            if (parent != null) {
                summaryKeys.add(parent);
            }
        }
        Json.Arr tasksJson = new Json.Arr();
        for (String key : keys) {
            tasksJson.item(taskJson(key, taskByKey.get(key), parentByKey.get(key),
                    summaryKeys.contains(key)));
        }

        Json.Obj calendarJson = new Json.Obj()
                .raw("workdays", workdaysJson(calendar))
                .raw("holidays", holidaysJson(calendar))
                .num("hoursPerDay", hoursPerDay);

        StringBuilder project = new StringBuilder(2048);
        project.append("{\"schemaVersion\":1,");
        project.append("\"id\":").append(Json.str(randomId())).append(',');
        project.append("\"name\":").append(Json.str(projectName(file))).append(',');
        project.append("\"startDate\":").append(Json.str(detectStartDate(file, calendar))).append(',');
        project.append("\"calendar\":").append(calendarJson).append(',');
        project.append("\"dependencies\":")
                .append(buildDependenciesJson(keys, taskByKey, summaryKeys)).append(',');
        project.append("\"tasks\":").append(tasksJson).append(',');
        project.append("\"createdAt\":").append(Json.str(java.time.Instant.now().toString())).append(',');
        project.append("\"updatedAt\":").append(Json.str(java.time.Instant.now().toString()));
        project.append('}');
        return project;
    }

    private String taskJson(String key, Task task, String parent, boolean summary) {
        boolean milestone = task.getMilestone();
        String name = normalizeName(task.getName(), key);
        double duration = summary || milestone ? 0d : mapDuration(task);
        if (summary) {
            warnOnce("SUMMARY_IGNORED", "摘要任务工期/依赖由子任务汇总，导入时按子任务重算", name);
        }
        return new Json.Obj()
                .str("id", key)
                .raw("parentId", Json.str(parent))
                .num("order", orderByKey.get(key))
                .str("name", name)
                .str("type", milestone ? "milestone" : "task")
                .num("duration", duration)
                .raw("constraint", mapConstraint(task, summary))
                .num("progress", clampProgress(task.getPercentageComplete()))
                .str("owner", ownerOf(task))
                .str("notes", task.getNotes() == null ? "" : task.getNotes())
                .build();
    }

    /** Duration → 工作日；不能整除四舍五入 + 警告 */
    private double mapDuration(Task task) {
        Duration duration = task.getDuration();
        if (duration == null) {
            return 1d;
        }
        double workdays = toMinutes(duration) / (hoursPerDay * 60d);
        double rounded = Math.round(workdays);
        if (rounded < 1) {
            return 1d;
        }
        if (Math.abs(workdays - rounded) > 1e-9) {
            warnings.add(new ReportWarning("DURATION_ROUNDED",
                    "工期 " + workdays + " 工作日非整数，已四舍五入为 " + (long) rounded,
                    task.getName()));
        }
        return rounded;
    }

    /** Duration → 分钟（按日历工时换算分钟/小时/周单位） */
    private double toMinutes(Duration duration) {
        TimeUnit units = duration.getUnits();
        double value = duration.getDuration();
        return switch (units) {
            case MINUTES -> value;
            case HOURS -> value * 60d;
            case DAYS, ELAPSED_DAYS -> value * hoursPerDay * 60d;
            case ELAPSED_HOURS -> value * 60d;
            case ELAPSED_MINUTES -> value;
            case WEEKS -> value * 5d * hoursPerDay * 60d;
            case MONTHS -> value * 20d * hoursPerDay * 60d;
            case YEARS -> value * 260d * hoursPerDay * 60d;
            default -> value;
        };
    }

    /** 约束映射：ASAP/SNET/MSO/FNET 直映；ALAP/FNLT/MFO 映射并警告（D-35 口径） */
    private String mapConstraint(Task task, boolean summary) {
        if (summary) {
            return "{\"type\":\"ASAP\"}";
        }
        ConstraintType type = task.getConstraintType();
        LocalDateTime date = task.getConstraintDate();
        String mapped;
        boolean warned = false;
        if (type == null) {
            mapped = "ASAP";
        } else {
            switch (type) {
                case START_NO_EARLIER_THAN, START_ON -> mapped = "SNET";
                case MUST_START_ON -> mapped = "MSO";
                case FINISH_NO_EARLIER_THAN -> mapped = "FNET";
                case FINISH_ON -> {
                    mapped = "FNET";
                    warned = true;
                }
                case AS_LATE_AS_POSSIBLE -> {
                    mapped = "ASAP";
                    warned = true;
                }
                case START_NO_LATER_THAN, FINISH_NO_LATER_THAN -> {
                    mapped = "SNET";
                    warned = true;
                }
                case MUST_FINISH_ON -> {
                    mapped = "ASAP";
                    warned = true;
                }
                default -> mapped = "ASAP";
            }
        }
        if (warned && type != null) {
            warnings.add(new ReportWarning("CONSTRAINT_MAPPED",
                    "约束 " + constraintLabel(type) + " 不支持，已映射为 " + mapped
                            + (date != null ? "（保留约束日期）" : "（约束日期已丢弃）"),
                    task.getName()));
        }
        if (date == null || "ASAP".equals(mapped)) {
            return "{\"type\":\"" + mapped + "\"}";
        }
        return "{\"type\":\"" + mapped + "\",\"date\":"
                + Json.str(ISO_DATE.format(date)) + "}";
    }

    private String constraintLabel(ConstraintType type) {
        return switch (type) {
            case AS_LATE_AS_POSSIBLE -> "越晚越好(ALAP)";
            case START_NO_LATER_THAN -> "开始不晚于(SNLT)";
            case FINISH_NO_LATER_THAN -> "完成不晚于(FNLT)";
            case MUST_FINISH_ON -> "必须完成于(MFO)";
            case FINISH_ON -> "必须完成于(FINISH_ON)";
            default -> String.valueOf(type);
        };
    }

    // ---------- 依赖 ----------

    /** 依赖：successor.getPredecessors()，FS/SS/FF/SF 直映，lag 换算工作日 */
    private String buildDependenciesJson(
            List<String> keys, Map<String, Task> taskByKey, Set<String> summaryKeys) {
        Json.Arr depsJson = new Json.Arr();
        int skipped = 0;
        Set<String> seen = new HashSet<>();
        for (String key : keys) {
            List<Relation> relations = taskByKey.get(key).getPredecessors();
            if (relations == null) {
                continue;
            }
            for (Relation relation : relations) {
                Task pred = relation.getPredecessorTask();
                if (pred == null) {
                    skipped++;
                    continue;
                }
                String predKey = keyOf(pred);
                if (!keys.contains(predKey) || predKey.equals(key)) {
                    skipped++;
                    continue;
                }
                if (summaryKeys.contains(predKey) || summaryKeys.contains(key)) {
                    warnOnce("SUMMARY_IGNORED",
                            "摘要任务不能设置依赖，相关依赖已跳过（改连叶子任务）", null);
                    skipped++;
                    continue;
                }
                String pair = predKey + "->" + key;
                if (!seen.add(pair)) {
                    continue;
                }
                depsJson.item(new Json.Obj()
                        .str("id", randomId())
                        .str("predecessorId", predKey)
                        .str("successorId", key)
                        .str("type", mapRelationType(relation.getType()))
                        .num("lag", mapLag(relation.getLag()))
                        .build());
            }
        }
        if (skipped > 0) {
            warnings.add(new ReportWarning("DEPENDENCY_SKIPPED",
                    "有 " + skipped + " 条依赖无法映射（前置任务缺失/空行/摘要依赖），已跳过", null));
        }
        return depsJson.build();
    }

    /** RelationType → PlanMini 依赖类型（FS/SS/FF/SF） */
    private String mapRelationType(RelationType type) {
        if (type == null) {
            return "FS";
        }
        return switch (type) {
            case START_START -> "SS";
            case FINISH_FINISH -> "FF";
            case START_FINISH -> "SF";
            default -> "FS"; // FINISH_START
        };
    }

    /** lag：换算为工作日；非整数四舍五入并警告 */
    private double mapLag(Duration lag) {
        if (lag == null) {
            return 0d;
        }
        double days = toMinutes(lag) / (hoursPerDay * 60d);
        double rounded = Math.round(days);
        if (Math.abs(days - rounded) > 1e-9) {
            warnings.add(new ReportWarning("LAG_ROUNDED",
                    "依赖 lag " + days + " 天非整数，已四舍五入为 " + (long) rounded + " 工作日", null));
        }
        return rounded;
    }

    // ---------- 日历与项目级 ----------

    private Json.Arr workdaysJson(ProjectCalendar calendar) {
        Json.Arr workdays = new Json.Arr();
        // 输出顺序 0=周日..6=周六（PlanMini WorkCalendar 口径）
        DayOfWeek[] order = {DayOfWeek.SUNDAY, DayOfWeek.MONDAY, DayOfWeek.TUESDAY,
                DayOfWeek.WEDNESDAY, DayOfWeek.THURSDAY, DayOfWeek.FRIDAY, DayOfWeek.SATURDAY};
        boolean anyWorking = false;
        for (int i = 0; i < order.length; i++) {
            if (isWorkingDayOfWeek(calendar, order[i])) {
                anyWorking = true;
                workdays.item(String.valueOf(i));
            }
        }
        if (!anyWorking) {
            for (int i = 1; i <= 5; i++) {
                workdays.item(String.valueOf(i));
            }
            warnOnce("CALENDAR_FALLBACK", "项目日历无工作日信息，已按周一至周五处理", null);
        }
        return workdays;
    }

    /** WORKING=工作日；NON_WORKING=否；DEFAULT=按常见默认（周一至五工作） */
    private boolean isWorkingDayOfWeek(ProjectCalendar calendar, DayOfWeek day) {
        if (calendar == null) {
            return false;
        }
        DayType type = calendar.getDayType(day);
        if (type == DayType.WORKING) {
            return true;
        }
        if (type == DayType.NON_WORKING) {
            return false;
        }
        return day != DayOfWeek.SATURDAY && day != DayOfWeek.SUNDAY;
    }

    private Json.Arr holidaysJson(ProjectCalendar calendar) {
        Json.Arr holidays = new Json.Arr();
        if (calendar == null || calendar.getCalendarExceptions() == null) {
            return holidays;
        }
        int count = 0;
        for (ProjectCalendarException exception : calendar.getCalendarExceptions()) {
            LocalDate day = exception.getFromDate();
            LocalDate end = exception.getToDate();
            int guard = 0;
            while (day != null && end != null && !day.isAfter(end) && guard < 400) {
                holidays.item(Json.str(ISO_DATE.format(day)));
                day = day.plusDays(1);
                guard++;
                count++;
            }
        }
        if (count > 0) {
            ignored.add("日历例外日期（已并入节假日 " + count + " 天）");
        }
        return holidays;
    }

    private String detectStartDate(ProjectFile file, ProjectCalendar calendar) {
        LocalDateTime start = file.getProjectProperties().getStartDate();
        for (Task task : file.getTasks()) {
            if (task == null || task.getNull()) {
                continue;
            }
            if (task.getStart() != null
                    && (start == null || task.getStart().isBefore(start))) {
                start = task.getStart();
            }
        }
        if (start == null) {
            return DEFAULT_FALLBACK_START;
        }
        // 顺延到最近工作日（与 core PROJECT_START_ROLLED 行为一致）
        int guard = 0;
        while (guard < 14 && !isWorkingDate(start, calendar)) {
            start = start.plusDays(1);
            guard++;
        }
        return ISO_DATE.format(start);
    }

    private boolean isWorkingDate(LocalDateTime date, ProjectCalendar calendar) {
        return isWorkingDayOfWeek(calendar, date.getDayOfWeek());
    }

    // ---------- 杂项 ----------

    private String keyOf(Task task) {
        Integer uid = task.getUniqueID();
        return uid == null ? "T-" + System.identityHashCode(task) : "T" + uid;
    }

    private String normalizeName(String name, String key) {
        if (name != null && !name.isBlank()) {
            return name;
        }
        warnings.add(new ReportWarning("NAME_EMPTY", "任务名称为空，已补「未命名任务」", key));
        return "未命名任务";
    }

    private String projectName(ProjectFile file) {
        ProjectProperties props = file.getProjectProperties();
        String name = props == null ? null : props.getName();
        return name == null || name.isBlank() ? "导入项目" : name;
    }

    private double clampProgress(Number progress) {
        if (progress == null) {
            return 0d;
        }
        return Math.max(0, Math.min(100, progress.doubleValue()));
    }

    /** 日历每日工时：getMinutesPerDay()（可为 null）→ 小时；异常值回退 8 */
    private double hoursPerDayOf(ProjectCalendar calendar) {
        Integer minutes = calendar.getMinutesPerDay();
        if (minutes == null || minutes <= 0) {
            return 8d;
        }
        double hours = minutes.doubleValue() / 60d;
        if (hours > 24 || Double.isNaN(hours)) {
            return 8d;
        }
        return hours;
    }

    /** 负责人：首个资源名；资源分配整体进 ignored（不支持完整导入） */
    private String ownerOf(Task task) {
        List<ResourceAssignment> assignments = task.getResourceAssignments();
        if (assignments == null || assignments.isEmpty()) {
            return "";
        }
        for (ResourceAssignment assignment : assignments) {
            if (assignment.getResource() != null && assignment.getResource().getName() != null
                    && !assignment.getResource().getName().isBlank()) {
                warnOnce("RESOURCES_IGNORED",
                        "资源/成本/基线字段不支持完整导入（仅首个资源名记为负责人）", null);
                return assignment.getResource().getName();
            }
        }
        warnOnce("RESOURCES_IGNORED", "资源/成本/基线字段不支持导入", null);
        return "";
    }

    private ProjectCalendar detectCalendar(ProjectFile file) {
        ProjectCalendar calendar = file.getDefaultCalendar();
        if (calendar != null) {
            return calendar;
        }
        List<ProjectCalendar> calendars = file.getCalendars();
        if (calendars != null && !calendars.isEmpty()) {
            warnOnce("CALENDAR_FALLBACK", "未找到默认日历，使用首个日历", null);
            return calendars.get(0);
        }
        warnOnce("CALENDAR_FALLBACK", "文件无日历，按周一至周五 8 小时处理", null);
        return null;
    }

    private void warnOnce(String code, String message, String source) {
        if (warnedCodes.add(code)) {
            warnings.add(new ReportWarning(code, message, source));
        }
    }

    private String randomId() {
        return java.util.UUID.randomUUID().toString().replace("-", "").substring(0, 10);
    }

    private String rootMessage(Throwable error) {
        Throwable current = error;
        while (current.getCause() != null && current.getCause() != current) {
            current = current.getCause();
        }
        return current.getMessage() == null ? current.getClass().getSimpleName()
                : current.getMessage();
    }

    private StringBuilder buildReportJson(ProjectFile file, String mpxjVersion) {
        int leafTasks = 0;
        int milestones = 0;
        int dependencyCount = 0;
        for (Task task : file.getTasks()) {
            if (task == null || task.getNull()) {
                continue;
            }
            if (task.getMilestone()) {
                milestones++;
            } else {
                leafTasks++;
            }
            if (task.getPredecessors() != null) {
                dependencyCount += task.getPredecessors().size();
            }
        }
        Json.Arr warningsJson = new Json.Arr();
        for (ReportWarning warning : warnings) {
            warningsJson.item(new Json.Obj()
                    .str("code", warning.code())
                    .str("message", warning.message())
                    .str("source", warning.source())
                    .build());
        }
        Json.Arr ignoredJson = new Json.Arr();
        for (String item : ignored) {
            ignoredJson.str(item);
        }
        return new StringBuilder(new Json.Obj()
                .str("sourceFormat", "mpp")
                .str("mpxjVersion", mpxjVersion)
                .num("taskCount", leafTasks)
                .num("milestoneCount", milestones)
                .num("dependencyCount", dependencyCount)
                .raw("warnings", warningsJson)
                .raw("ignored", ignoredJson)
                .build());
    }

    private String detectMpxjVersion() {
        Package pkg = Task.class.getPackage();
        if (pkg != null && pkg.getImplementationVersion() != null) {
            return pkg.getImplementationVersion();
        }
        return "unknown";
    }
}
