// utils.js
/**
 * 工具函数集合
 */

/**
 * 生成指定长度的随机字符串（数字、字母、符号组合）
 * @param {number} length - 期望长度（修复：实际生成 length 位，原代码生成 length+1 位）
 * @param {string|number} hasNum - '1' 包含数字，'0' 不包含
 * @param {string|number} hasChar - '1' 包含字母，'0' 不包含
 * @param {string|number} hasSymbol - '1' 包含符号，'0' 不包含
 * @param {string|number} caseSense - '1' 保持大小写混合，'0' 统一大小写
 * @param {string|number} lowerCase - 当 caseSense='0' 时，'0' 转大写，'1' 转小写
 * @returns {string} 随机字符串
 */
function genEnCode(length, hasNum, hasChar, hasSymbol, caseSense, lowerCase) {
    // 修复：循环 length 次，而不是 length+1 次（原代码 i >= 0）
    let result = '';
    for (let i = 0; i < length; i++) {
        let charCode;
        let valid = false;
        let attempts = 0;
        // 防止死循环，最多尝试 1000 次
        while (!valid && attempts < 1000) {
            attempts++;
            charCode = Math.floor(Math.random() * 94) + 33; // ASCII 33~126

            // 检查是否包含数字
            if (hasNum == '0' && charCode >= 48 && charCode <= 57) continue;
            // 检查是否包含字母
            if (hasChar == '0' && ((charCode >= 65 && charCode <= 90) || (charCode >= 97 && charCode <= 122))) continue;
            // 检查是否包含符号
            if (hasSymbol == '0' && ((charCode >= 33 && charCode <= 47) || (charCode >= 58 && charCode <= 64) || (charCode >= 91 && charCode <= 96) || (charCode >= 123 && charCode <= 126))) continue;

            valid = true;
        }

        if (!valid) {
            // 保底：如果随机不到合适的字符，使用数字 '0'（实际生产极少发生）
            charCode = 48;
        }

        result += String.fromCharCode(charCode);
    }

    // 统一大小写
    if (caseSense == '0') {
        result = (lowerCase == '0') ? result.toUpperCase() : result.toLowerCase();
    }

    return result;
}

/**
 * 安全解析页码，确保返回正整数
 * @param {any} pageParam - 可能是字符串、数字等
 * @param {number} defaultPage - 默认页码，默认为 1
 * @returns {number} 正整数页码
 */
function parsePage(pageParam, defaultPage = 1) {
    if (pageParam === undefined || pageParam === null) return defaultPage;
    const parsed = parseInt(pageParam, 10);
    if (isNaN(parsed) || parsed < 1) return defaultPage;
    return parsed;
}

/**
 * 安全解析 JSON 字符串，失败时返回默认值
 * @param {string} str - JSON 字符串
 * @param {any} fallback - 解析失败时返回的值，默认为 null
 * @returns {any}
 */
function safeJsonParse(str, fallback = null) {
    if (typeof str !== 'string') return fallback;
    try {
        return JSON.parse(str);
    } catch {
        return fallback;
    }
}

/**
 * 将 Date 对象或日期字符串转为秒级时间戳
 * @param {Date|string} date - 日期对象或可解析的日期字符串
 * @returns {number} 秒级时间戳
 */
function toTimestamp(date) {
    const d = typeof date === 'string' ? new Date(date) : date;
    if (!(d instanceof Date) || isNaN(d.getTime())) {
        throw new Error('无效日期');
    }
    return Math.floor(d.getTime() / 1000);
}

/**
 * 检查是否为有效的正整数时间戳（秒级）
 * @param {any} ts - 待检查值
 * @returns {boolean}
 */
function isValidTimestamp(ts) {
    if (typeof ts !== 'number' || !Number.isInteger(ts)) return false;
    return ts > 0;
}

/**
 * 延迟函数（用于重试或节流）
 * @param {number} ms - 延迟毫秒数
 * @returns {Promise<void>}
 */
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 将日期字符串解析为北京时间（UTC+8）当天的零点对应的秒级时间戳
 * @param {string} dateStr - 日期字符串，支持 '2026.08.02' 或 '2026-08-02' 或 '2026-8-2'
 * @returns {number} 秒级时间戳（UTC）
 * @throws {Error} 日期无效时抛出
 */
function parseDateChinaToTimestamp(dateStr) {
    // 替换分隔符为 '-'，并取日期部分（去除时间）
    let normalized = dateStr.replace(/[./]/g, '-').split(' ')[0];
    // 分割年月日，补零
    const parts = normalized.split('-');
    if (parts.length !== 3) {
        throw new Error(`无效日期格式: ${dateStr}`);
    }
    const year = parts[0];
    const month = parts[1].padStart(2, '0');
    const day = parts[2].padStart(2, '0');
    const iso = `${year}-${month}-${day}T00:00:00+08:00`;
    const date = new Date(iso);
    if (isNaN(date.getTime())) {
        throw new Error(`无效日期: ${dateStr}`);
    }
    return Math.floor(date.getTime() / 1000);
}

module.exports = {
    genEnCode,
    parsePage,
    safeJsonParse,
    toTimestamp,
    isValidTimestamp,
    sleep,
    parseDateChinaToTimestamp,  // 新增
};