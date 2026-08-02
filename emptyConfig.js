/**
 * emptyConfig.js
 * 将 config.json 中的所有值置空（保留键名结构），输出到 config.empty.json
 * 
 * 使用：
 *   node emptyConfig.js
 * 
 * 可选参数：
 *   --output <文件名>  指定输出文件（默认 config.empty.json）
 */

const fs = require('fs');
const path = require('path');

// 解析命令行参数
const args = process.argv.slice(2);
let outputFile = 'config.empty.json';
for (let i = 0; i < args.length; i++) {
    if (args[i] === '--output' && i + 1 < args.length) {
        outputFile = args[i + 1];
        i++;
        break;
    }
}

const configPath = path.resolve(__dirname, 'config.json');
const outputPath = path.resolve(__dirname, outputFile);

if (!fs.existsSync(configPath)) {
    console.error(`❌ 配置文件 ${configPath} 不存在`);
    process.exit(1);
}

const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));

/**
 * 递归将值置空
 */
function emptyValue(value) {
    if (value === null || value === undefined) {
        return null;
    }
    const type = typeof value;
    if (type === 'string') {
        return '';
    }
    if (type === 'number') {
        return 0;
    }
    if (type === 'boolean') {
        return false;
    }
    if (Array.isArray(value)) {
        return [];
    }
    if (type === 'object') {
        const obj = {};
        for (const key of Object.keys(value)) {
            obj[key] = emptyValue(value[key]);
        }
        return obj;
    }
    return null; // 未知类型
}

const emptyConfig = emptyValue(config);

// 写入文件
fs.writeFileSync(outputPath, JSON.stringify(emptyConfig, null, 2), 'utf8');
console.log(`✅ 空配置已生成: ${outputPath}`);
console.log('所有值已置空（字符串 → "", 数字 → 0, 布尔 → false, 数组 → [], 对象 → {}）');