import org.mpxj.ConstraintType;
import org.mpxj.Duration;
import org.mpxj.ProjectFile;
import org.mpxj.Relation;
import org.mpxj.RelationType;
import org.mpxj.Task;
import org.mpxj.TimeUnit;
import org.mpxj.reader.UniversalProjectReader;
import org.mpxj.writer.FileFormat;
import org.mpxj.writer.UniversalProjectWriter;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;

/**
 * Round-trip 自证 fixture 生成器（D-80 验收 2）。
 *
 * 用 MPXJ 构建一个已知结构的项目并用 UniversalProjectWriter 写出
 * （MSPDI XML 内容、.mpp 扩展名——UniversalProjectReader 按内容识别格式，
 * 与真实 .mpp 走同一条读取入口），再立即用 UniversalProjectReader 回读确认。
 *
 * 结构（断言基线）：
 * - 3 级任务树：阶段一（L1）→ 需求调研/需求评审（L2）；阶段二（L1）→ 设计（L2）→ 前端开发/后端开发（L3）
 * - 依赖（全部叶子对叶子）：需求调研 --FS lag1--> 需求评审；需求调研 --SS lag2--> 前端开发；
 *         前端开发 --FS--> 后端开发；需求评审 --FS--> 方案确认
 * - 1 个里程碑：方案确认
 * - 约束：需求调研 MSO 2026-01-05；前端开发 SNET 2026-02-02
 * - 进度：需求调研 50%
 */
public final class MakeFixture {

    private MakeFixture() {
    }

    public static void main(String[] args) throws Exception {
        String outputPath = args.length > 0 ? args[0] : "fixture.mpp";

        ProjectFile file = new ProjectFile();
        file.getProjectProperties().setName("MPXJ Round-trip 项目");

        Task stage1 = file.getTasks().add();
        stage1.setName("阶段一·需求");
        stage1.setOutlineLevel(1);

        Task research = file.getTasks().add();
        research.setName("需求调研");
        research.setOutlineLevel(2);
        research.setDuration(Duration.getInstance(3, TimeUnit.DAYS));
        research.setConstraintType(ConstraintType.MUST_START_ON);
        research.setConstraintDate(at(2026, 1, 5));
        research.setPercentageComplete(50);

        Task review = file.getTasks().add();
        review.setName("需求评审");
        review.setOutlineLevel(2);
        review.setDuration(Duration.getInstance(1, TimeUnit.DAYS));
        review.addPredecessor(relation(research, review, RelationType.FINISH_START, 1));

        Task stage2 = file.getTasks().add();
        stage2.setName("阶段二·开发");
        stage2.setOutlineLevel(1);

        Task design = file.getTasks().add();
        design.setName("设计");
        design.setOutlineLevel(2);
        design.setDuration(Duration.getInstance(2, TimeUnit.DAYS));

        Task frontend = file.getTasks().add();
        frontend.setName("前端开发");
        frontend.setOutlineLevel(3);
        frontend.setDuration(Duration.getInstance(3, TimeUnit.DAYS));
        frontend.setConstraintType(ConstraintType.START_NO_EARLIER_THAN);
        frontend.setConstraintDate(at(2026, 2, 2));
        // SS lag 依赖连叶子任务（需求调研 → 前端开发）；设计是摘要任务，依赖会被正确跳过
        frontend.addPredecessor(relation(research, frontend, RelationType.START_START, 2));

        Task backend = file.getTasks().add();
        backend.setName("后端开发");
        backend.setOutlineLevel(3);
        backend.setDuration(Duration.getInstance(4, TimeUnit.DAYS));
        backend.addPredecessor(relation(frontend, backend, RelationType.FINISH_START, 0));

        Task milestone = file.getTasks().add();
        milestone.setName("方案确认");
        milestone.setOutlineLevel(1);
        milestone.setMilestone(true);
        milestone.setDuration(Duration.getInstance(0, TimeUnit.DAYS));
        milestone.addPredecessor(relation(review, milestone, RelationType.FINISH_START, 0));

        new UniversalProjectWriter(FileFormat.MSPDI).write(file, outputPath);

        // 立即回读，确认 UniversalProjectReader 能按内容识别并解析
        ProjectFile roundTrip = new UniversalProjectReader().read(outputPath);
        if (roundTrip == null || roundTrip.getTasks().size() < 8) {
            throw new IllegalStateException("fixture 回读失败，任务数异常");
        }
        System.out.println("fixture 写出并回读成功：" + outputPath
                + " tasks=" + roundTrip.getTasks().size());
    }

    private static Relation.Builder relation(Task pred, Task successor, RelationType type, int lagDays) {
        return new Relation.Builder()
                .predecessorTask(pred)
                .successorTask(successor)
                .type(type)
                .lag(Duration.getInstance(lagDays, TimeUnit.DAYS));
    }

    private static LocalDateTime at(int year, int month, int day) {
        return LocalDateTime.of(LocalDate.of(year, month, day), LocalTime.MIDNIGHT);
    }
}
