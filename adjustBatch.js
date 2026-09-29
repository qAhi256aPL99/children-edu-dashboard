/**
 * adjustBatch.js
 * 调整指定学生的每周释放节数（频率调整）
 * 调整范围：从最近已释放的课程所在批次开始（包括该批次），统一重新分配后续课程的释放时间
 * 更新方式：批量 UPSERT（INSERT ... ON DUPLICATE KEY UPDATE），减少数据库交互
 * 
 * 命令行使用：
 *   查询ID:        node adjustBatch.js --search=<姓名>
 *   按姓名调整:    node adjustBatch.js --name=<姓名> --batch=<节数>
 *   按ID调整:      node adjustBatch.js --id=<学生ID> --batch=<节数>
 * 
 * 模块调用：
 *   const { adjustStudentBatchSize, searchStudent } = require('./adjustBatch');
 *   adjustStudentBatchSize(1001, 3, (msg) => console.log(msg)).then(console.log);
 */

const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');

/**
 * 创建数据库连接池
 */
function createPool() {
    const config = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'config.json'), 'utf8'));
    return mysql.createPool({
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
}

/**
 * 搜索学生信息（按姓名模糊查询）
 * @param {string} name - 姓名（支持模糊匹配）
 * @returns {Promise<Array<{id: number, name: string, code: string}>>}
 */
async function searchStudent(name) {
    if (!name || typeof name !== 'string' || name.trim() === '') {
        throw new Error('请提供有效的姓名');
    }
    const pool = createPool();
    const connection = await pool.getConnection();
    try {
        const [rows] = await connection.query(
            'SELECT id, name, code FROM users WHERE name LIKE ? ORDER BY id',
            [`%${name.trim()}%`]
        );
        return rows;
    } finally {
        connection.release();
        await pool.end();
    }
}

/**
 * 调整学生的每周释放节数（批量更新）
 * @param {number|string} studentId - 学生ID（users.id）
 * @param {number} newBatch - 新的每周节数（必须 > 0）
 * @param {Function} [onProgress] - 进度回调函数，接收进度消息字符串
 * @returns {Promise<Object>} 调整结果
 */
async function adjustStudentBatchSize(studentId, newBatch, onProgress = null, options = {}) {
    if (!Number.isInteger(newBatch) || newBatch < 1) {
        throw new Error('每周节数必须为正整数');
    }

    const defaultProgress = (msg) => console.log(`[进度] ${msg}`);
    const progress = typeof onProgress === 'function' ? onProgress : defaultProgress;

    const externalPool = options.pool || null;
    const preview = options.preview === true;
    const pool = externalPool || createPool();
    const connection = await pool.getConnection();

    try {
        progress('检查学生信息...');
        // 1. 检查学生是否存在
        const [userRows] = await connection.query(
            'SELECT id, name FROM users WHERE id = ?',
            [studentId]
        );
        if (userRows.length === 0) {
            throw new Error(`学生 ID ${studentId} 不存在`);
        }
        const studentName = userRows[0].name;
        progress(`学生：${studentName} (ID: ${studentId})`);

        // 2. 获取该学生的所有课程（不限制完成状态），按顺序
        progress('获取课程列表...');
        const [records] = await connection.query(
            `SELECT u.lessonid, u.starttime, l.classlevel, l.lessonno
             FROM userlesson u
             JOIN vapp_lesson_getendlessonlist l ON u.lessonid = l.lessonid
             WHERE u.id = ?
             ORDER BY l.classlevel ASC, l.lessonno ASC`,
            [studentId]
        );

        if (records.length === 0) {
            return {
                studentId,
                studentName,
                newBatch,
                affectedCourses: 0,
                message: `学生 ${studentName} (ID: ${studentId}) 没有课程记录，无需调整`
            };
        }

        const now = Math.floor(Date.now() / 1000);

        // 3. 确定调整起点（最近释放批次或第一个未来课程）
        let startIndex = -1;
        let baseTime = null;

        // 查找最后一个已释放的课程时间
        let lastReleasedTime = null;
        for (let i = records.length - 1; i >= 0; i--) {
            if (records[i].starttime <= now) {
                lastReleasedTime = records[i].starttime;
                break;
            }
        }

        if (lastReleasedTime !== null) {
            startIndex = records.findIndex(r => r.starttime >= lastReleasedTime);
            if (startIndex !== -1) {
                baseTime = lastReleasedTime;
                progress(`找到最近释放的批次时间：${new Date(baseTime * 1000).toLocaleString()}，从该批次开始调整`);
            }
        }

        if (startIndex === -1) {
            // 没有已释放的课程，查找第一个未来课程
            const futureIndex = records.findIndex(r => r.starttime > now);
            if (futureIndex === -1) {
                return {
                    studentId,
                    studentName,
                    newBatch,
                    affectedCourses: 0,
                    message: `学生 ${studentName} (ID: ${studentId}) 所有课程均已释放，无需调整`
                };
            }
            startIndex = futureIndex;
            baseTime = records[startIndex].starttime;
            progress(`没有已释放的课程，从第一个未来课程开始调整（时间：${new Date(baseTime * 1000).toLocaleString()}）`);
        }

        // 4. 待调整的课程列表
        const toAdjust = records.slice(startIndex);
        if (toAdjust.length === 0) {
            return {
                studentId,
                studentName,
                newBatch,
                affectedCourses: 0,
                message: '没有需要调整的课程'
            };
        }
        progress(`待调整课程数：${toAdjust.length}`);

        // 5. 计算新时间
        const intervalSeconds = 7 * 24 * 60 * 60;
        const updates = [];
        for (let i = 0; i < toAdjust.length; i++) {
            const batchIndex = Math.floor(i / newBatch);
            const newStartTime = baseTime + batchIndex * intervalSeconds;
            if (newStartTime !== toAdjust[i].starttime) {
                updates.push({
                    lessonid: toAdjust[i].lessonid,
                    newStartTime,
                    oldStartTime: toAdjust[i].starttime
                });
            }
        }

        if (updates.length === 0) {
            return {
                studentId,
                studentName,
                newBatch,
                affectedCourses: 0,
                message: `新频率与原频率一致，无需更新`
            };
        }

        const result = {
            studentId: Number(studentId),
            studentName,
            newBatch,
            preview,
            affectedCourses: updates.length,
            firstOldStarttime: updates[0].oldStartTime,
            firstNewStarttime: updates[0].newStartTime,
            lastOldStarttime: updates[updates.length - 1].oldStartTime,
            lastNewStarttime: updates[updates.length - 1].newStartTime,
        };

        if (preview) {
            return { ...result, message: `预计调整 ${updates.length} 节课的释放时间` };
        }

        progress(`需要更新 ${updates.length} 节课，使用批量 UPSERT 更新`);

        // 6. 批量更新（使用 INSERT ... ON DUPLICATE KEY UPDATE）
        await connection.beginTransaction();
        try {
            const values = updates.map(item => {
                const id_lessonid = `${studentId}_${item.lessonid}`;
                return [item.lessonid, item.newStartTime, studentId, id_lessonid];
            });
            const placeholders = values.map(() => '(?, ?, ?, ?)').join(', ');
            const flatValues = values.flat();

            await connection.query(
                `INSERT INTO userlesson (lessonid, starttime, id, id_lessonid)
                 VALUES ${placeholders}
                 ON DUPLICATE KEY UPDATE starttime = VALUES(starttime)`,
                flatValues
            );

            await connection.commit();
            progress(`批量更新成功，共更新 ${updates.length} 条记录`);
        } catch (err) {
            await connection.rollback();
            progress('批量更新失败，已回滚');
            throw err;
        }

        // 7. 返回结果
        return { ...result, message: `成功调整 ${updates.length} 节课的释放时间（从最近释放批次开始）` };

    } catch (error) {
        progress(`错误：${error.message}`);
        throw error;
    } finally {
        connection.release();
        if (!externalPool) {
            await pool.end();
            progress('数据库连接已关闭');
        }
    }
}

// ==================== 命令行入口 ====================
function main() {
    const args = process.argv.slice(2);
    
    // 查询命令 --search
    const searchArg = args.find(a => a.startsWith('--search='));
    if (searchArg) {
        const name = searchArg.split('=')[1];
        if (!name) {
            console.error('请提供姓名，例如：--search=张三');
            process.exit(1);
        }
        searchStudent(name)
            .then(rows => {
                if (rows.length === 0) {
                    console.log('未找到匹配的学生');
                } else {
                    console.log('匹配的学生列表：');
                    console.table(rows.map(r => ({ ID: r.id, 姓名: r.name, 注册码: r.code })));
                }
                process.exit(0);
            })
            .catch(err => {
                console.error('查询失败:', err.message);
                process.exit(1);
            });
        return;
    }

    // 调整参数
    const argId = args.find(a => a.startsWith('--id='));
    const argName = args.find(a => a.startsWith('--name='));
    const argBatch = args.find(a => a.startsWith('--batch='));

    if (!argBatch) {
        console.error('必须提供 --batch=<每周节数>');
        console.log('用法：');
        console.log('  node adjustBatch.js --id=<学生ID> --batch=<节数>');
        console.log('  node adjustBatch.js --name=<姓名> --batch=<节数>');
        process.exit(1);
    }

    const newBatch = parseInt(argBatch.split('=')[1], 10);
    if (isNaN(newBatch) || newBatch < 1) {
        console.error('--batch 必须为正整数');
        process.exit(1);
    }

    if (argId) {
        const studentId = parseInt(argId.split('=')[1], 10);
        if (isNaN(studentId)) {
            console.error('--id 必须为整数');
            process.exit(1);
        }
        adjustStudentBatchSize(studentId, newBatch, (msg) => console.log(`[进度] ${msg}`))
            .then(result => {
                console.log('\n调整结果：');
                console.log(JSON.stringify(result, null, 2));
                process.exit(0);
            })
            .catch(err => {
                console.error('调整失败:', err.message);
                process.exit(1);
            });
        return;
    }

    if (argName) {
        const name = argName.split('=')[1];
        if (!name) {
            console.error('请提供姓名，例如：--name=张三');
            process.exit(1);
        }
        searchStudent(name)
            .then(rows => {
                if (rows.length === 0) {
                    console.error(`未找到姓名包含 "${name}" 的学生`);
                    process.exit(1);
                }
                if (rows.length === 1) {
                    const studentId = rows[0].id;
                    console.log(`找到唯一学生：${rows[0].name} (ID: ${studentId})`);
                    return adjustStudentBatchSize(studentId, newBatch, (msg) => console.log(`[进度] ${msg}`));
                } else {
                    console.log(`找到 ${rows.length} 个匹配的学生，请使用 --id 指定具体 ID：`);
                    console.table(rows.map(r => ({ ID: r.id, 姓名: r.name, 注册码: r.code })));
                    console.log('示例：node adjustBatch.js --id=<ID> --batch=' + newBatch);
                    process.exit(0);
                }
            })
            .then(result => {
                if (result) {
                    console.log('\n调整结果：');
                    console.log(JSON.stringify(result, null, 2));
                    process.exit(0);
                }
            })
            .catch(err => {
                console.error('操作失败:', err.message);
                process.exit(1);
            });
        return;
    }

    // 帮助信息
    console.log(`
使用方法：
  查询学生ID:     node adjustBatch.js --search=<姓名>
  按姓名调整:     node adjustBatch.js --name=<姓名> --batch=<每周节数>
  按ID调整:       node adjustBatch.js --id=<学生ID> --batch=<每周节数>

示例：
  node adjustBatch.js --search=张三
  node adjustBatch.js --name=张三 --batch=3
  node adjustBatch.js --id=1001 --batch=3
    `);
    process.exit(0);
}

if (require.main === module) {
    main();
}

module.exports = { adjustStudentBatchSize, searchStudent };
