const DAY_SECONDS = 24 * 60 * 60;
const WEEK_SECONDS = 7 * DAY_SECONDS;

function validateRelease(release) {
    if (!release || !release.type) throw new Error('请选择放课模式');
    if (release.type === 'batch') {
        if (!Number.isInteger(release.batchSize) || release.batchSize < 1) {
            throw new Error('每周放课节数必须为正整数');
        }
        return;
    }
    if (release.type === 'weekday') {
        if (!Array.isArray(release.weekdays) || release.weekdays.length === 0) {
            throw new Error('请至少选择一个放课星期');
        }
        if (release.weekdays.some(day => !Number.isInteger(day) || day < 0 || day > 6)) {
            throw new Error('放课星期无效');
        }
        return;
    }
    throw new Error('不支持的放课模式');
}

function calculateReleaseTimes(count, release, baseTimestamp) {
    validateRelease(release);
    if (!Number.isInteger(count) || count < 0) throw new Error('课程数量无效');
    if (!Number.isInteger(baseTimestamp) || baseTimestamp <= 0) throw new Error('开始日期无效');

    if (release.type === 'batch') {
        return Array.from({ length: count }, (_, index) =>
            baseTimestamp + Math.floor(index / release.batchSize) * WEEK_SECONDS
        );
    }

    const weekdays = [...new Set(release.weekdays)].sort((a, b) => a - b);
    const result = [];
    const currentDate = new Date(baseTimestamp * 1000);
    currentDate.setHours(0, 0, 0, 0);
    while (!weekdays.includes(currentDate.getDay())) {
        currentDate.setDate(currentDate.getDate() + 1);
    }
    while (result.length < count) {
        if (weekdays.includes(currentDate.getDay())) {
            result.push(Math.floor(currentDate.getTime() / 1000));
        }
        currentDate.setDate(currentDate.getDate() + 1);
    }
    return result;
}

async function getStudentPlan(connection, studentId) {
    const [rows] = await connection.query(
        `SELECT ul.lessonid, ul.starttime, ul.id_lessonid, l.classlevel, l.lessonno, l.lessonname
         FROM userlesson ul
         LEFT JOIN vapp_lesson_getendlessonlist l ON l.lessonid = ul.lessonid
         WHERE ul.id = ?
         ORDER BY l.classlevel, l.lessonno, ul.lessonid`,
        [studentId]
    );
    return rows;
}

function selectPlanScope(records, scope, now = Math.floor(Date.now() / 1000), fromtime = null) {
    if (fromtime !== null) {
        const timestamp = Number(fromtime);
        if (!Number.isInteger(timestamp) || timestamp <= 0) throw new Error('生效日期无效');
        return records.filter(record => Number(record.starttime) >= timestamp);
    }
    if (scope === 'all') return records;
    if (scope === 'future') return records.filter(record => Number(record.starttime) > now);
    throw new Error('调整范围无效');
}

function summarizeChanges(records, newTimes) {
    const changes = records.map((record, index) => ({
        lessonid: record.lessonid,
        lessonname: record.lessonname,
        oldStarttime: Number(record.starttime),
        newStarttime: Number(newTimes[index]),
    })).filter(change => change.oldStarttime !== change.newStarttime);
    return {
        affectedCourses: changes.length,
        firstOldStarttime: changes[0]?.oldStarttime || null,
        firstNewStarttime: changes[0]?.newStarttime || null,
        lastOldStarttime: changes.at(-1)?.oldStarttime || null,
        lastNewStarttime: changes.at(-1)?.newStarttime || null,
        changes,
    };
}

async function shiftStudentPlan(pool, studentId, options) {
    const days = Number(options.days);
    if (!Number.isInteger(days) || days === 0) throw new Error('顺延或提前天数必须为非零整数');
    const connection = await pool.getConnection();
    try {
        const records = selectPlanScope(
            await getStudentPlan(connection, studentId),
            options.scope || 'future',
            undefined,
            options.fromtime ?? null
        );
        if (!records.length) return { affectedCourses: 0 };
        const delta = days * DAY_SECONDS;
        const summary = summarizeChanges(records, records.map(record => Number(record.starttime) + delta));
        if (options.preview) return { ...summary, days, preview: true };
        await connection.beginTransaction();
        for (const record of summary.changes) {
            await connection.query(
                'UPDATE userlesson SET starttime = ? WHERE id = ? AND lessonid = ?',
                [record.newStarttime, studentId, record.lessonid]
            );
        }
        await connection.commit();
        return { ...summary, days };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

async function rescheduleStudentPlan(pool, studentId, options) {
    const connection = await pool.getConnection();
    try {
        const records = selectPlanScope(
            await getStudentPlan(connection, studentId),
            options.scope || 'future',
            undefined,
            options.fromtime ?? null
        );
        if (!records.length) return { affectedCourses: 0 };
        const times = calculateReleaseTimes(records.length, options.release, Number(options.starttime));
        const summary = summarizeChanges(records, times);
        if (options.preview) return { ...summary, release: options.release, preview: true };
        await connection.beginTransaction();
        for (const change of summary.changes) {
            await connection.query(
                'UPDATE userlesson SET starttime = ? WHERE id = ? AND lessonid = ?',
                [change.newStarttime, studentId, change.lessonid]
            );
        }
        await connection.commit();
        return { ...summary, release: options.release };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

module.exports = {
    calculateReleaseTimes,
    shiftStudentPlan,
    rescheduleStudentPlan,
};
