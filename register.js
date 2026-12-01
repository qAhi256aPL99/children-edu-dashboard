/**
 * register.js
 * 学生批量注册 & 课程释放时间预生成 & 课程前缀查询
 * 
 * 支持三种输入方式：
 * 1. Excel 文件（通过 config.formPath 指定）—— 命令行无参数直接运行
 * 2. JSON 对象（供前端调用或命令行直接传参）
 * 3. 命令行快速调用 JSON 模式
 * 
 * ─── 命令行用法 ─────────────────────────────────────────────
 * 
 * # 1. 使用 Excel 注册（默认）
 * node register.js
 * 
 * # 2. 查询课程前缀（返回组、序号、名称）
 * node register.js --search-course=K3
 * 
 * # 3. 直接传入 JSON 字符串注册（返回 JSON 结果）
 * node register.js --json='{"students":["张三","李四"],"startCourse":{"group":1,"order":1},"release":{"type":"batch","batchSize":3},"startDate":"2026-08-02","trialCount":5}'
 * 
 * # 4. 从 JSON 文件读取注册（返回 JSON 结果）
 * node register.js --json-file=./data.json
 * 
 * ─── JSON 数据格式说明 ──────────────────────────────────────
 * {
 *   "students": ["姓名1", "姓名2", ...],           // 必填，学生姓名数组
 *   "startCourse": {                              // 必填，起点课程
 *     "group": 1,                                // 课程组 (classlevel)
 *     "order": 1                                 // 组内序号 (lessonno)
 *   },
 *   "release": {                                 // 必填，释放规则
 *     "type": "batch",                          // "batch" 或 "weekday"
 *     "batchSize": 3                            // type=batch 时必需，每批节数
 *     // 或
 *     // "type": "weekday",
 *     // "weekdays": [1, 4]                    // 1=周一, 4=周四，0=周日
 *   },
 *   "startDate": "2026-08-02",                    // 必填，基准日期（北京时间）
 *   "trialCount": 5                              // 可选，只生成前 N 节课（试听课），不传或 0 则生成全部
 * }
 * 
 * ─── 返回结果（JSON 格式）──────────────────────────────────
 * 成功：{ "code": 0, "data": [ { "name": "张三", "id": 101, "code": "AbC123" }, ... ] }
 * 失败：{ "code": 1, "message": "错误信息" }
 * 
 * ─── 模块调用 ──────────────────────────────────────────────
 * const { registerFromJson, register, searchCoursesByPrefix } = require('./register');
 * // 注册（JSON）
 * const result = await registerFromJson(jsonData);
 * // 注册（Excel）
 * const result = await register();
 * // 查询课程前缀
 * const courses = await searchCoursesByPrefix('K3');
 */

const mysql = require('mysql2/promise');
const _ = require('lodash');
const xlsx = require('xlsx');
const { calculateReleaseTimes } = require('./coursePlan');
const path = require('path');
const fs = require('fs');
const { genEnCode, parseDateChinaToTimestamp } = require('./utils');

// ===== 支持环境变量覆盖数据库名 =====
const rawConfig = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'config.json'), 'utf8'));
const config = {
    ...rawConfig,
    mysql: {
        ...rawConfig.mysql,
        database: process.env.DB_DATABASE || rawConfig.mysql.database,
    }
};

/**
 * 核心注册函数：批量注册学生并生成课程释放计划
 * @param {string[]} studentNames - 学生姓名数组
 * @param {number} startGroup - 起点课程组 (classlevel)
 * @param {number} startOrder - 起点课程组内序号 (lessonno)
 * @param {Object} release - 释放规则 { type: 'batch', batchSize: number } 或 { type: 'weekday', weekdays: number[] }
 * @param {string|number} baseDate - 基准日期，格式 'YYYY-MM-DD' 或时间戳（秒），将按北京时间零点解析
 * @param {Object} options - 可选参数 { pool: mysql.Pool, connection: mysql.Connection } 用于外部事务
 * @param {number} [trialCount=0] - 可选，只生成前 N 节课（试听课），0 或负数表示生成全部课程
 * @returns {Promise<Array<{name: string, id: number, code: string}>>} 注册用户列表
 */
async function bulkRegister(studentNames, startGroup, startOrder, release, baseDate, options = {}, trialCount = 0) {
    if (!Array.isArray(studentNames) || studentNames.length === 0) {
        throw new Error('学生列表不能为空');
    }
    if (typeof startGroup !== 'number' || typeof startOrder !== 'number') {
        throw new Error('起点课程组和序号必须为数字');
    }
    if (!release || typeof release !== 'object') {
        throw new Error('释放规则必须为对象');
    }
    if (release.type === 'batch' && (!Number.isInteger(release.batchSize) || release.batchSize < 1)) {
        throw new Error('batch 类型需提供正整数 batchSize');
    }
    if (release.type === 'weekday' && (!Array.isArray(release.weekdays) || release.weekdays.length === 0)) {
        throw new Error('weekday 类型需提供 weekdays 数组');
    }
    if (!baseDate) {
        throw new Error('基准日期不能为空');
    }

    // 解析基准日期为北京时间零点时间戳（秒）
    let baseTimestamp;
    if (typeof baseDate === 'number' && baseDate > 0) {
        baseTimestamp = baseDate;
    } else {
        baseTimestamp = parseDateChinaToTimestamp(String(baseDate));
    }

    // 获取数据库连接（若外部传入则复用，否则新建）
    let pool = options.pool;
    let externalConnection = options.connection;
    let closePool = false;
    if (!pool) {
        pool = mysql.createPool({
            host: config.mysql.host,
            port: config.mysql.port,
            user: config.mysql.user,
            password: config.mysql.password,
            database: config.mysql.database,
            waitForConnections: true,
            connectionLimit: 10,
            queueLimit: 0,
            connectTimeout: 20000,
        });
        closePool = true;
    }

    const connection = externalConnection || await pool.getConnection();
    const shouldReleaseConnection = !externalConnection;

    try {
        // 1. 查询从起点到末尾的所有课程
        const [allLessons] = await pool.query(
            `SELECT lessonid, classlevel, lessonno, lessonname
             FROM vapp_lesson_getendlessonlist
             WHERE classlevel > 0
             ORDER BY classlevel, lessonno`
        );

        const startLesson = allLessons.find(l => l.classlevel === startGroup && l.lessonno === startOrder);
        if (!startLesson) {
            throw new Error(`未找到起点课程 (classlevel=${startGroup}, lessonno=${startOrder})`);
        }

        // 过滤出从起点开始的课程
        let lessonList = allLessons.filter(l =>
            (l.classlevel > startGroup) || (l.classlevel === startGroup && l.lessonno >= startOrder)
        );
        if (lessonList.length === 0) {
            throw new Error('起点之后没有课程');
        }

        // 如果指定了 trialCount 且为正数，则只取前 N 节（试听课）
        if (typeof trialCount === 'number' && trialCount > 0) {
            if (trialCount < lessonList.length) {
                lessonList = lessonList.slice(0, trialCount);
            }
            // 若 trialCount >= lessonList.length，则保留全部
        }

        // 2. 批量插入用户
        const userValues = studentNames.map(name => [name, genEnCode(11, '1', '1', '0', '1', '0')]);
        const placeholders = userValues.map(() => '(?, ?)').join(', ');
        const flatValues = userValues.flat();
        await connection.query(
            `INSERT INTO users (name, code) VALUES ${placeholders}
             ON DUPLICATE KEY UPDATE code = VALUES(code)`,
            flatValues
        );

        // 查询插入的用户 id 和 code
        const nameList = studentNames.map(n => `'${n}'`).join(',');
        const [userRows] = await connection.query(
            `SELECT id, name, code FROM users WHERE name IN (${nameList})`
        );
        const userIds = userRows.map(r => r.id);
        const userMap = {};
        userRows.forEach(r => { userMap[r.name] = { id: r.id, code: r.code }; });

        // 3. 计算释放时间
        const releases = [];
        const releaseTimes = calculateReleaseTimes(lessonList.length, release, baseTimestamp);
        for (let i = 0; i < lessonList.length; i++) {
            const lesson = lessonList[i];
            for (const uid of userIds) {
                releases.push({
                    lessonid: lesson.lessonid,
                    starttime: releaseTimes[i],
                    id: uid,
                    id_lessonid: `${uid}_${lesson.lessonid}`
                });
            }
        }

        // 4. 批量插入 userlesson
        if (releases.length > 0) {
            const values = releases.map(r => [r.lessonid, r.starttime, r.id, r.id_lessonid]);
            const placeholders = values.map(() => '(?, ?, ?, ?)').join(', ');
            const flatValues = values.flat();
            await connection.query(
                `INSERT INTO userlesson (lessonid, starttime, id, id_lessonid)
                 VALUES ${placeholders}
                 ON DUPLICATE KEY UPDATE starttime = VALUES(starttime)`,
                flatValues
            );
        }

        // 返回注册用户信息
        const result = studentNames.map(name => ({
            name,
            id: userMap[name]?.id,
            code: userMap[name]?.code
        })).filter(u => u.id);

        return result;

    } finally {
        if (shouldReleaseConnection) {
            connection.release();
        }
        if (closePool) {
            await pool.end();
        }
    }
}

/**
 * 从 JSON 对象注册（供前端调用）
 * @param {Object} json - 必须包含 students, startCourse, release, startDate
 * @param {string[]} json.students - 姓名数组
 * @param {Object} json.startCourse - { group: number, order: number }
 * @param {Object} json.release - { type: 'batch', batchSize: number } 或 { type: 'weekday', weekdays: number[] }
 * @param {string} json.startDate - 基准日期，如 '2026-08-02'
 * @param {number} [json.trialCount] - 可选，只生成前 N 节课（试听课）
 * @returns {Promise<Array<{name, id, code}>>}
 */
async function registerFromJson(json, options = {}) {
    if (!json || typeof json !== 'object') {
        throw new Error('JSON 数据无效');
    }
    const { students, startCourse, release, startDate, trialCount } = json;
    if (!Array.isArray(students) || students.length === 0) {
        throw new Error('students 必须为非空数组');
    }
    if (!startCourse || typeof startCourse.group !== 'number' || typeof startCourse.order !== 'number') {
        throw new Error('startCourse 需包含 group 和 order 数字字段');
    }
    if (!release || !release.type) {
        throw new Error('release 需包含 type 字段');
    }
    if (!startDate) {
        throw new Error('startDate 必须提供');
    }
    // 校验 trialCount 类型（可选）
    if (trialCount !== undefined && (typeof trialCount !== 'number' || trialCount < 0)) {
        throw new Error('trialCount 必须为非负整数');
    }

    return await bulkRegister(
        students,
        startCourse.group,
        startCourse.order,
        release,
        startDate,
        options,
        trialCount  // 传递，若未定义则 bulkRegister 内部默认 0
    );
}

/**
 * 从 Excel 文件注册（原 register 功能）
 * @returns {Promise<Array<{name, id, code}>>}
 */
async function registerFromExcel() {
    const pool = mysql.createPool({
        host: config.mysql.host,
        port: config.mysql.port,
        user: config.mysql.user,
        password: config.mysql.password,
        database: config.mysql.database,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
        connectTimeout: 20000,
    });

    const excelPath = path.resolve(__dirname, config.formPath);
    const excel = xlsx.readFile(excelPath);
    const sheetName = excel.SheetNames[0];
    const sheet_json = xlsx.utils.sheet_to_json(excel.Sheets[sheetName]);

    const connection = await pool.getConnection();
    let allRegistered = [];

    try {
        await connection.beginTransaction();

        const [allLessons] = await pool.query(
            'SELECT lessonid, classlevel, lessonno, lessonname FROM vapp_lesson_getendlessonlist WHERE classlevel > 0 ORDER BY classlevel, lessonno'
        );

        for (const item of sheet_json) {
            let grade, remark, names = [];
            let baseTimestamp;
            try {
                grade = item['Grade'].match(/[^-&]+/g).map(value => value.trim()).filter(value => value);
                names = grade.slice(1);
                remark = item['Remark'].match(/(?<=\d\.).+?(?=  |$)/g)
                    .map(title => title.trim())
                    .filter(value => value)
                    .map(title => `%${title}%`);
                const dateMatch = item['更新时间'].match(/[\d.]+/);
                if (!dateMatch) throw new Error('日期缺失');
                baseTimestamp = parseDateChinaToTimestamp(dateMatch[0]);
            } catch (error) {
                console.log('跳过行:', item, error.message);
                continue;
            }

            if (names.length === 0) continue;

            const matchedLessons = allLessons.filter(l =>
                l.lessonname.startsWith(grade[0]) && l.lessonname.includes((remark[0] || '').replace(/%/g, ''))
            );
            if (matchedLessons.length === 0) {
                console.log(`未匹配到课程: ${grade[0]} ${remark[0]}`);
                continue;
            }
            const startLesson = matchedLessons[0];
            const { classlevel, lessonno } = startLesson;

            const batchSize = remark.length || 1;
            const release = { type: 'batch', batchSize };

            // Excel 模式不限制试听课，总是生成全部课程
            const result = await bulkRegister(
                names,
                classlevel,
                lessonno,
                release,
                baseTimestamp,
                { pool, connection },
                0   // 不限制
            );
            allRegistered = allRegistered.concat(result);
        }

        await connection.commit();
        console.log(`注册完成，共注册 ${allRegistered.length} 位学员。`);
        return allRegistered;

    } catch (error) {
        await connection.rollback();
        console.error('注册失败，已回滚:', error);
        throw error;
    } finally {
        connection.release();
        await pool.end();
    }
}

/**
 * 按课程名称前缀查询课程组和课程次序
 * @param {string} prefix - 课程名称前缀，例如 'K3'
 * @returns {Promise<Array<{lessonid: number, classlevel: number, lessonno: number, lessonname: string}>>}
 */
async function searchCoursesByPrefix(prefix, options = {}) {
    if (!prefix || typeof prefix !== 'string' || prefix.trim() === '') {
        throw new Error('前缀不能为空');
    }
    const activePool = options.pool || mysql.createPool({
        host: config.mysql.host,
        port: config.mysql.port,
        user: config.mysql.user,
        password: config.mysql.password,
        database: config.mysql.database,
        waitForConnections: true,
        connectionLimit: 5,
        queueLimit: 0,
        connectTimeout: 20000,
    });
    const connection = await activePool.getConnection();
    try {
        const [rows] = await connection.query(
            `SELECT lessonid, classlevel, lessonno, lessonname
             FROM vapp_lesson_getendlessonlist
             WHERE classlevel > 0 AND lessonname LIKE ?
             ORDER BY classlevel, lessonno`,
            [`${prefix.trim()}%`]
        );
        return rows;
    } finally {
        connection.release();
        if (!options.pool) {
            await activePool.end();
        }
    }
}

// 为了保持兼容，将 register 指向 registerFromExcel
const register = registerFromExcel;

// ==================== 导出 ====================
module.exports = {
    bulkRegister,
    registerFromJson,
    registerFromExcel,
    register,
    searchCoursesByPrefix,
};
// ==================== 命令行入口 ====================
if (require.main === module) {
    (async () => {
        const args = process.argv.slice(2);

        // 显示帮助（无参数或 --help/-h）
        if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
            console.log(`
📚 学生注册工具 - 用法说明

  node register.js [选项]

选项：
  --search-course=<前缀>     查询课程，例如：--search-course=K3
  --json='{...}'             直接传入 JSON 字符串注册
  --json-file=<路径>         从 JSON 文件读取注册数据
  --excel                    使用 Excel 文件注册（默认读取 config.formPath）
  --json                     强制输出纯 JSON（与 --search-course、注册或 --excel 一起使用）
  --help, -h                 显示此帮助信息

示例：
  node register.js --search-course=K3
  node register.js --json='{"students":["张三"],"startCourse":{"group":1,"order":1},"release":{"type":"batch","batchSize":1},"startDate":"2026-08-02"}'
  node register.js --json-file=./data.json --json
  node register.js --excel

📌 注意：若不指定任何选项，将显示此帮助信息。
            `);
            process.exit(0);
        }

        // 是否输出纯 JSON
        const outputJson = args.includes('--json');
        // 过滤掉 --json 参数，得到实际选项
        const realArgs = args.filter(a => a !== '--json');

        // 1. 处理 --search-course
        const searchCourseArg = realArgs.find(a => a.startsWith('--search-course='));
        if (searchCourseArg) {
            const prefix = searchCourseArg.split('=')[1];
            try {
                const result = await searchCoursesByPrefix(prefix);
                if (outputJson) {
                    console.log(JSON.stringify({ code: 0, data: result }, null, 2));
                } else {
                    console.log(`\n✅ 找到 ${result.length} 个匹配的课程（前缀: "${prefix}"）：`);
                    if (result.length > 0) {
                        const tableData = result.map((r, idx) => ({
                            '序号': idx + 1,
                            '课程ID': r.lessonid,
                            '组': r.classlevel,
                            '课次': r.lessonno,
                            '课程名称': r.lessonname
                        }));
                        console.table(tableData);
                    } else {
                        console.log('⚠️  未找到匹配的课程。');
                    }
                }
            } catch (err) {
                if (outputJson) {
                    console.log(JSON.stringify({ code: 1, message: err.message }));
                } else {
                    console.error(`❌ 错误：${err.message}`);
                }
            }
            process.exit(0);
        }

        // 2. 处理 --json
        const jsonArg = realArgs.find(a => a.startsWith('--json='));
        if (jsonArg) {
            let jsonStr = jsonArg.substring('--json='.length);
            try {
                const jsonData = JSON.parse(jsonStr);
                const result = await registerFromJson(jsonData);
                if (outputJson) {
                    console.log(JSON.stringify({ code: 0, data: result }, null, 2));
                } else {
                    console.log(`\n✅ 注册成功！共注册 ${result.length} 位学员：`);
                    const tableData = result.map((r, idx) => ({
                        '序号': idx + 1,
                        '姓名': r.name,
                        'ID': r.id,
                        '注册码': r.code
                    }));
                    console.table(tableData);
                }
            } catch (err) {
                if (outputJson) {
                    console.log(JSON.stringify({ code: 1, message: err.message }));
                } else {
                    console.error(`❌ 注册失败：${err.message}`);
                }
            }
            process.exit(0);
        }

        // 3. 处理 --json-file
        const jsonFileArg = realArgs.find(a => a.startsWith('--json-file='));
        if (jsonFileArg) {
            const filePath = jsonFileArg.split('=')[1];
            try {
                const fileContent = fs.readFileSync(filePath, 'utf8');
                const jsonData = JSON.parse(fileContent);
                const result = await registerFromJson(jsonData);
                if (outputJson) {
                    console.log(JSON.stringify({ code: 0, data: result }, null, 2));
                } else {
                    console.log(`\n✅ 从文件 "${filePath}" 注册成功！共 ${result.length} 位学员：`);
                    const tableData = result.map((r, idx) => ({
                        '序号': idx + 1,
                        '姓名': r.name,
                        'ID': r.id,
                        '注册码': r.code
                    }));
                    console.table(tableData);
                }
            } catch (err) {
                if (outputJson) {
                    console.log(JSON.stringify({ code: 1, message: err.message }));
                } else {
                    console.error(`❌ 注册失败：${err.message}`);
                }
            }
            process.exit(0);
        }

        // 4. 处理 --excel（显式执行 Excel 注册）
        if (realArgs.includes('--excel')) {
            try {
                // registerFromExcel 已导入
                const result = await registerFromExcel();
                if (outputJson) {
                    console.log(JSON.stringify({ code: 0, data: result }, null, 2));
                } else {
                    console.log(`\n✅ Excel 注册完成！共注册 ${result.length} 位学员。`);
                    if (result.length > 0) {
                        const tableData = result.map((r, idx) => ({
                            '序号': idx + 1,
                            '姓名': r.name,
                            'ID': r.id,
                            '注册码': r.code
                        }));
                        console.table(tableData);
                    }
                }
            } catch (err) {
                if (outputJson) {
                    console.log(JSON.stringify({ code: 1, message: err.message }));
                } else {
                    console.error(`❌ Excel 注册失败：${err.message}`);
                }
            }
            process.exit(0);
        }

        // 如果走到这里，说明没有匹配任何有效选项
        console.log('❌ 无效选项，请使用 --help 查看帮助。');
        process.exit(1);
    })().catch(err => {
        console.error('❌ 发生未捕获的错误：', err);
        process.exit(1);
    });
}
