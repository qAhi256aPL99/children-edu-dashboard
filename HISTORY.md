# CK-DASHBOARD：功能历史与双向来源

记录族：`CK-HISTORY-20261208-01`；修订 2；2026-12-08。具体映射和来源版本见本仓 [history/lineage.json](history/lineage.json)，不依赖原工作区文件。正常安装、开发、部署和备份说明仍在 README.md、BACKUP.md 及既有项目文档。

## 归档反向入口

对应冻结归档记录 `CK-ARCHIVE-20261202`，来源单元 `CK-SRC-003`、`CK-SRC-004`、`CK-SRC-006`、`CK-SRC-009`、`CK-SRC-010`。在归档内按归档编号 → 来源编号 → `CK-DASHBOARD` 查找本成果的当前提交、bundle 和校验记录。归档可迁移，固定编号不变。公开落点为 GitHub `qAhi256aPL99/children-edu-dashboard` 的 `main`。

## 来自哪里，怎样处理

原件在私有冻结归档保留，工作副本按目录提取、按功能拆分/合组、推断无Git阶段，随后脱敏并补齐工程运行条件。公开成果不是所有原仓的普通 Git merge，也不是全体原始文件的原样复制。早期搬迁日志不完整；现在补证不冒充当时封存。

| 来源编号 | 脱敏来源目录 | 关系 | 提交对应 |
| --- | --- | --- | --- |
| CK-SRC-003 | `children-edu-api` | reachable-history-and-recorded-disposition | 0 条历史对应；0 条阶段对应 |
| CK-SRC-004 | `children-edu-dashboard` | same-family-prototype-per-provenance-D-001 | 0 条历史对应；1 条阶段对应 |
| CK-SRC-006 | `compass-kids-server` | reachable-history-and-recorded-disposition | 4 条历史对应；0 条阶段对应 |
| CK-SRC-009 | `private-projects/children-edu-api` | reachable-history-and-recorded-disposition | 0 条历史对应；0 条阶段对应 |
| CK-SRC-010 | `private-projects/children-edu-dashboard` | same-family-prototype-per-provenance-D-001 | 1 条历史对应；1 条阶段对应 |

每条来源在 lineage.json 内绑定后补捕获的源HEAD/refs与旧目录指纹、处理结论、exact_history_matches 和 stage_matches。历史对应按提交 trailer 与源仓可达性核验，可能是共享祖先，不证明独占来源或整个工作树被复制；阶段对应按已有 provenance/处置表推断并限定置信度。没有直接 trailer 对应时，不能自动判为未整理，也不补造逐文件或精确提交归因。当前工作区后期开发、文档与工程修复见时间线，不归因给较早原件。

## 项目内容与演进

注册/资源删除/课程重命名/预复习导入 → 早期React原型 → 课程与学员管理、认证Web面板 → 注册计划、重排课、批次、试听转正 → 自包含和私有输入快照接口。

下方列出基线内的全部功能及收尾提交，能从提交行为了解项目内容；lineage.json 同时保存原提交/功能组/重建标签证据。

## 完成与版本先后

功能和自包含审计基线：`34447b0b231190410424d287974cce13f1fae8d8`。此前三个中间说明对象已在本轮按功能合并，不属于当前分支祖先，完整旧新映射见 lineage.json。本修订所属的单一文档提交是当前记录载体，其哈希通过 Git 取得，不在文件内预填包含自己的哈希。来源侧记录实际成果 HEAD、bundle及版本接续关系。

本批历史整理已完成，排除项有据；后续修订不意味着原批次从未完成。比较几份成果先看 record_family、revision、基线和祖先关系：后代可以继续修复，分叉可能互不包含，文件日期、目录版本号和提交数量不单独证明谁取代谁。历史再次改写必须另存旧新提交映射；prototype/superseded 候选只作为历史证据，不假定与本成果线性相接。

## 去向、保存范围与准确核验

目标云端：[https://github.com/qAhi256aPL99/children-edu-dashboard](https://github.com/qAhi256aPL99/children-edu-dashboard) 的 `main`；2026-12-09 核验 HEAD：`1c6aa80d6e717e44b627ee7ac512c8e88008d1b4`。私有归档记录本地位置、成果 bundle、SHA-256 和核验时间；公开文档不存私有绝对路径。

原件私有保留；原始 bundle 保存源Git历史；成果仓库及成果 bundle 保存脱敏重建历史。bundle均不保证覆盖全部未提交/忽略文件、数据库或外部对象。副本是否独立备份、是否可跨机恢复另行核实。

拿到一份成果时，先对照记录族、来源编号及版本，再核验 content_baseline 与映射中的成果提交确实可达。源提交经过重建通常不再是成果的 Git 祖先，不能直接对源哈希做祖先测试便判为未合入。仅同名、代码相似或记录编号一致不能单独证明同一份成果；需要具体提交映射与来源版本证据共同支持。

## 完整性、使用边界与证据限制

功能历史覆盖和去向审计已完成；原始物理副本完整性是另一问题。后补的 refs/HEAD、目录指纹和状态计数不能保证合并当刻每个文件存在；HEAD不覆盖脏工作树/忽略文件，状态计数还包含后来增加的说明。不可读项不因功能覆盖通过而消失。无法证明的物理封存明确为未知，不重新冒充已验收。

原件可能含秘密，保持只读私有；本仓继续开发按正常项目文档进行，运行不得直接使用旧真实配置。已完成本地验证不等于已上线、已公开或已完成真实恢复。

## 基线提交的拓扑顺序

| 顺序 | 完整成果提交 | 功能或行为 |
| --- | --- | --- |
| 1 | `90a2380936a9b6b0c147e6460378a1a6ec70dd1d` | feat(dashboard): import student registrations from workbooks |
| 2 | `f60ac4333c92843499799fc6a4cd4a32654b1ec5` | feat(dashboard): delete orphaned object-storage resources |
| 3 | `e54a54392fdfe01eaf81fbcf5ad3f204688f6710` | feat(dashboard): rename and reorder lesson records |
| 4 | `104581937b5f7c42f372409f10cd48aab0891c5d` | feat(dashboard): import prereview video resources |
| 5 | `6e404f7b687b33fbf05c744e6b18c4f980468663` | feat(dashboard): add workbook templates for imports |
| 6 | `7e8718c908878576dd4abebf7f278b3b8503c009` | feat(dashboard): prototype React user management |
| 7 | `26a271c255891207ff4cef9e18c86e262b542ab0` | chore(dashboard): add shared utilities and config sanitization |
| 8 | `cd71fd5da3d519990e1816c893d008bf6e47bcb2` | feat(dashboard): synchronize course metadata from workbooks |
| 9 | `782547c47c5550eae212ad3f3c24e88c606d394d` | feat(dashboard): clean database-linked object-storage files |
| 10 | `0d344bc968f535730d4d430602b09d9d48d6c71e` | feat(dashboard): preview, back up, and delete student records |
| 11 | `e5be85768441480980901fb28eab93be4b25d751` | feat(dashboard): establish the authenticated web management panel |
| 12 | `9818e350babb915aeddf6f91812f40f330f2647c` | feat(dashboard): support flexible student registration plans |
| 13 | `cf1943d0cb1da8e65e7a7b1bc94c7ddc7b9fccaa` | feat(dashboard): reschedule student course plans |
| 14 | `f230ec836297bd9aea2f60012437deb74917befe` | feat(dashboard): adjust lesson release batches |
| 15 | `848bd38ec9911ef86b99b22aef8faddee4583bb1` | feat(dashboard): convert trial students to long-term courses |
| 16 | `ffdddf90d83ad8e6379ed73fa42e03cee00de3aa` | feat(dashboard): add advanced student and lesson-plan operations |
| 17 | `5057ce1ada8acc86f09c6f2d52176a5a5b9c0bfb` | build(dashboard): publish the current administration panel assets |
| 18 | `a7ab99f3c44b9c63c47a507b81e6db733aa50daa` | docs(dashboard): document sanitized public operation |
| 19 | `ea3c401dd3a6a1c3c39a203ecff7873e360fa885` | build(dashboard): make tools and web app independently reproducible |
| 20 | `c4abb05a4a475924031c5e1eee4423428d045070` | docs(ops): define private input backup procedure |
| 21 | `da3317ddf9c5d42c8530f6f8a80c46950e80e347` | feat(ops): export and verify private dashboard state |
| 22 | `90db67b39538d26775303f9e415bf125d584b287` | fix(ops): verify backup checksum index |
| 23 | `12bba4d9df7b760c2628876b9a6fc696e30cf65a` | feat(ops): restore dashboard snapshots in isolation |
| 24 | `34447b0b231190410424d287974cce13f1fae8d8` | feat(backup): preserve legacy dashboard JSON configuration |
