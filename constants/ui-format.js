// constants/ui-format.js
// 极简占位符格式化：format('共{n}个月', { n: 3 }) -> '共3个月'
// 仅供 JS 侧拼接界面文案使用；WXML 不能调用函数，含变量的文案一律在 JS 算好后再 setData。
function format(tpl, vars) {
  if (tpl == null) return '';
  return String(tpl).replace(/\{([A-Za-z0-9_]+)\}/g, function (m, key) {
    if (vars && Object.prototype.hasOwnProperty.call(vars, key) && vars[key] != null) {
      return String(vars[key]);
    }
    return m;
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = format;
}
