/* 昵称敏感词：与 server/lib/sensitive-words.mjs 保持一致，tests/e2e/auth.spec.js 有前后端一致性断言 */
(() => {
  'use strict';

  /* 只拦明确词组，不拦单字，避免误伤常见游戏昵称（不死鸟、鬼影、秒杀、血月、刀塔等） */
  const SENSITIVE_WORD_GROUPS = {
    profanity: [
      '傻逼', '傻b', '煞笔', '沙比', 'sb', '装逼', '牛逼', '草泥马', '尼玛', '泥马',
      '你妈', '妈的', '他妈', '操你', '日你', 'fuck', 'shit', 'bitch', 'asshole',
      '废物', '垃圾', '白痴', '智障', '脑残', '狗东西', '杂种', '婊子',
    ],
    sexual: [
      '色情', '黄色', '黄片', 'av', '成人内容', '成人影片', '成人网站',
      '淫秽', '嫖娼', '卖淫', '妓女', '裸体', '脱衣',
      '性交', '做爱', '约炮', '炮友', '骚货', '鸡巴', '阴茎', '阴道', '春药',
      '迷奸', '猥亵', '色狼', '援交', 'porn', 'sex', 'nsfw', 'hentai',
      '萝莉', '福利姬', '奶子',
    ],
    violence: [
      '砍死', '打死', '殴打', '砍人', '杀人', '灭门', '凌辱',
      '虐杀', '屠杀', '暴力', '血腥', '自残', '割腕',
    ],
    gambling: [
      '赌博', '博彩', '彩票', '赌场', '下注', '押注', '庄家',
      '赌球', '赌钱', '赌徒', '老虎机', '梭哈', '六合彩', '私彩',
    ],
    horror: [
      '骷髅', '僵尸', '幽灵', '恶魔', '恐怖', '惊悚', '血腥',
      '诅咒', '怨灵', '厉鬼', '丧尸', '木乃伊', '噩梦',
    ],
  };

  const SENSITIVE_WORDS = [...new Set(Object.values(SENSITIVE_WORD_GROUPS).flat())];

  const SENSITIVE_NAME_MESSAGE = '昵称包含不适宜的词语（辱骂、色情、暴力、赌博或恐怖相关内容），请更换后重试';

  const VARIANT_MAP = {
    '媽': '妈', '罵': '骂', '賭': '赌', '殺': '杀', '屍': '尸',
    '賤': '贱', '滾': '滚', '騷': '骚', '槍': '枪', '幣': '币',
    '黃': '黄', '脫': '脱', '陰': '阴', '雞': '鸡', '腦': '脑',
    '殘': '残', '壞': '坏', '惡': '恶', '靈': '灵', '驚': '惊', '墳': '坟',
    '0': 'o', '1': 'l', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's',
  };

  function normalizeForSensitiveCheck(value) {
    if (typeof value !== 'string') return '';
    return value
      .normalize('NFKC')
      .toLowerCase()
      .split('')
      .map((char) => VARIANT_MAP[char] || char)
      .join('')
      .replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
  }

  /* 短英文词按整词边界匹配，避免 av 误伤 avatar、sb 误伤 sbird */
  function matchesShortAscii(normalized, target) {
    const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?![a-z0-9])`).test(normalized);
  }

  function findSensitiveWord(value) {
    const normalized = normalizeForSensitiveCheck(value);
    if (!normalized) return null;
    for (const [group, words] of Object.entries(SENSITIVE_WORD_GROUPS)) {
      for (const word of words) {
        const target = normalizeForSensitiveCheck(word);
        if (!target) continue;
        const shortAscii = /^[a-z0-9]+$/.test(target) && target.length <= 3;
        if (shortAscii ? matchesShortAscii(normalized, target) : normalized.includes(target)) {
          return { group, word };
        }
      }
    }
    return null;
  }

  window.SensitiveWords = {
    SENSITIVE_WORD_GROUPS,
    SENSITIVE_WORDS,
    SENSITIVE_NAME_MESSAGE,
    normalizeForSensitiveCheck,
    findSensitiveWord,
  };
})();
