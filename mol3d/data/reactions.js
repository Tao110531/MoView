// 方程式变形实验室的数据层。
// 舞台坐标统一使用 1040 × 420 的 viewBox；同一种元素之间建立一一对应的
// “反应物原子 → 生成物原子”关系：优先保留原有连接，其次缩短总位移，方程式两边必须满足原子守恒。
(function () {
  'use strict';

  var COLORS = {
    H: '#e9eff8',
    C: '#52647c',
    N: '#5578ff',
    O: '#e85858',
    Cl: '#46b980',
    Na: '#a66cff'
  };
  var TEXT_COLORS = {
    H: '#1b2a41',
    C: '#f8fbff',
    N: '#ffffff',
    O: '#ffffff',
    Cl: '#05281a',
    Na: '#ffffff'
  };
  var RADII = { H: 18, C: 21, N: 21, O: 21, Cl: 23, Na: 23 };

  var RAW = [
    {
      id: 'methane-combustion',
      title: '甲烷完全燃烧',
      category: '燃烧反应 · 氧化反应',
      reactantText: 'CH₄ + 2O₂',
      productText: 'CO₂ + 2H₂O',
      arrowSymbol: '→',
      condition: '点燃',
      conditionLines: ['点燃'],
      insight: '甲烷分子中的 C 最终进入 CO₂，H 进入 H₂O；每 1 个 CH₄ 需要 2 个 O₂ 分子。反应前后 C、H、O 原子的种类和数目都没有改变。',
      reactants: [
        { formula: 'CH₄', center: [100, 175], tag: [100, 255], atoms: [['C', 0, 0], ['H', -40, -38], ['H', 40, -38], ['H', -40, 38], ['H', 40, 38]], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]] },
        { formula: 'O₂', center: [295, 95], tag: [295, 146], atoms: [['O', -30, 0], ['O', 30, 0]], bonds: [[0, 1, 2]] },
        { formula: 'O₂', center: [310, 238], tag: [310, 289], atoms: [['O', -30, 0], ['O', 30, 0]], bonds: [[0, 1, 2]] }
      ],
      products: [
        { formula: 'CO₂', center: [680, 122], tag: [680, 175], atoms: [['C', 0, 0], ['O', -54, 0], ['O', 54, 0]], bonds: [[0, 1, 2], [0, 2, 2]] },
        { formula: 'H₂O', center: [860, 105], tag: [860, 160], atoms: [['O', 0, 0], ['H', -38, -32], ['H', 38, -32]], bonds: [[0, 1, 1], [0, 2, 1]] },
        { formula: 'H₂O', center: [866, 250], tag: [866, 320], atoms: [['O', 0, 0], ['H', -38, 34], ['H', 38, 34]], bonds: [[0, 1, 1], [0, 2, 1]] }
      ]
    },
    {
      id: 'hydrogen-combustion',
      title: '氢气在氧气中燃烧',
      category: '化合反应 · 燃烧反应',
      reactantText: '2H₂ + O₂',
      productText: '2H₂O',
      arrowSymbol: '→',
      condition: '点燃',
      conditionLines: ['点燃'],
      insight: '2 个 H₂ 分子与 1 个 O₂ 分子恰好提供 4 个 H 和 2 个 O，生成 2 个 H₂O 后，每种原子的数目都与反应前一致。',
      reactants: [
        { formula: 'H₂', center: [105, 115], tag: [105, 162], atoms: [['H', -28, 0], ['H', 28, 0]], bonds: [[0, 1, 1]] },
        { formula: 'H₂', center: [115, 250], tag: [115, 297], atoms: [['H', -28, 0], ['H', 28, 0]], bonds: [[0, 1, 1]] },
        { formula: 'O₂', center: [310, 183], tag: [310, 236], atoms: [['O', -34, 0], ['O', 34, 0]], bonds: [[0, 1, 2]] }
      ],
      products: [
        { formula: 'H₂O', center: [690, 135], tag: [690, 188], atoms: [['O', 0, 0], ['H', -40, -32], ['H', 40, -32]], bonds: [[0, 1, 1], [0, 2, 1]] },
        { formula: 'H₂O', center: [770, 275], tag: [770, 346], atoms: [['O', 0, 0], ['H', -40, 34], ['H', 40, 34]], bonds: [[0, 1, 1], [0, 2, 1]] }
      ]
    },
    {
      id: 'co-combustion',
      title: '一氧化碳燃烧',
      category: '燃烧反应 · 氧化反应',
      reactantText: '2CO + O₂',
      productText: '2CO₂',
      arrowSymbol: '→',
      condition: '点燃',
      conditionLines: ['点燃'],
      insight: 'CO 中的 C 从 +2 价升高到 +4 价，O₂ 中的 O 从 0 价降低到 −2 价。两个 CO 分子各得到 1 个 O 原子，变成两个 CO₂ 分子。',
      reactants: [
        { formula: 'CO', center: [110, 110], tag: [110, 157], atoms: [['C', -32, 0], ['O', 32, 0]], bonds: [[0, 1, 3]] },
        { formula: 'CO', center: [120, 255], tag: [120, 302], atoms: [['C', -32, 0], ['O', 32, 0]], bonds: [[0, 1, 3]] },
        { formula: 'O₂', center: [320, 185], tag: [320, 238], atoms: [['O', -34, 0], ['O', 34, 0]], bonds: [[0, 1, 2]] }
      ],
      products: [
        { formula: 'CO₂', center: [690, 120], tag: [690, 174], atoms: [['C', 0, 0], ['O', -54, 0], ['O', 54, 0]], bonds: [[0, 1, 2], [0, 2, 2]] },
        { formula: 'CO₂', center: [700, 270], tag: [700, 324], atoms: [['C', 0, 0], ['O', -54, 0], ['O', 54, 0]], bonds: [[0, 1, 2], [0, 2, 2]] }
      ]
    },
    {
      id: 'h2o2-decomposition',
      title: '过氧化氢分解制氧气',
      category: '分解反应 · 催化',
      reactantText: '2H₂O₂',
      productText: '2H₂O + O₂↑',
      arrowSymbol: '→',
      condition: 'MnO₂',
      conditionLines: ['MnO₂'],
      insight: '过氧化氢在二氧化锰催化下分解：2 个 H₂O₂ 分子生成 2 个 H₂O 分子和 1 个 O₂ 分子。反应前后 H、O 原子数保持守恒，MnO₂ 是催化剂。',
      reactants: [
        { formula: 'H₂O₂', center: [105, 115], tag: [105, 176], atoms: [['O', -27, 0], ['O', 27, 0], ['H', -55, -34], ['H', 55, -34]], bonds: [[0, 1, 1], [0, 2, 1], [1, 3, 1]] },
        { formula: 'H₂O₂', center: [115, 265], tag: [115, 326], atoms: [['O', -27, 0], ['O', 27, 0], ['H', -55, -34], ['H', 55, -34]], bonds: [[0, 1, 1], [0, 2, 1], [1, 3, 1]] }
      ],
      products: [
        { formula: 'H₂O', center: [680, 115], tag: [680, 167], atoms: [['O', 0, 0], ['H', -40, -32], ['H', 40, -32]], bonds: [[0, 1, 1], [0, 2, 1]] },
        { formula: 'H₂O', center: [730, 250], tag: [730, 312], atoms: [['O', 0, 0], ['H', -40, 33], ['H', 40, 33]], bonds: [[0, 1, 1], [0, 2, 1]] },
        { formula: 'O₂', center: [895, 132], tag: [895, 185], atoms: [['O', -32, 0], ['O', 32, 0]], bonds: [[0, 1, 2]] }
      ]
    },
    {
      id: 'neutralization',
      title: '盐酸与氢氧化钠中和',
      category: '复分解反应 · 中和反应',
      reactantText: 'HCl + NaOH',
      productText: 'NaCl + H₂O',
      arrowSymbol: '→',
      condition: '常温',
      conditionLines: ['常温'],
      insight: '中和反应的实质是 H⁺ 与 OH⁻ 结合生成 H₂O；Na⁺ 与 Cl⁻ 结合成 NaCl。原子重新配对，H、O、Na、Cl 四种原子的数目都没有改变。',
      reactants: [
        { formula: 'HCl', center: [105, 105], tag: [105, 156], atoms: [['H', -30, 0], ['Cl', 32, 0]], bonds: [[0, 1, 1]] },
        { formula: 'NaOH', center: [290, 205], tag: [290, 262], atoms: [['Na', -45, 0], ['O', 0, 0], ['H', 45, 0]], bonds: [[0, 1, 1], [1, 2, 1]] }
      ],
      products: [
        { formula: 'NaCl', center: [700, 130], tag: [700, 182], atoms: [['Na', -37, 0], ['Cl', 37, 0]], bonds: [[0, 1, 1]] },
        { formula: 'H₂O', center: [870, 245], tag: [870, 298], atoms: [['O', 0, 0], ['H', -40, -32], ['H', 40, -32]], bonds: [[0, 1, 1], [0, 2, 1]] }
      ]
    },
    {
      id: 'ammonia-synthesis',
      title: '合成氨',
      category: '化合反应 · 可逆反应',
      reactantText: 'N₂ + 3H₂',
      productText: '2NH₃',
      arrowSymbol: '⇌',
      condition: '高温、高压、催化剂',
      conditionLines: ['高温、高压', '催化剂'],
      insight: 'N₂ 中的 N≡N 三键和 H₂ 中的 H—H 键断裂，N 原子与 H 原子重新形成 N—H 键。1 个 N₂ 与 3 个 H₂ 反应生成 2 个 NH₃，原子数守恒。合成氨是可逆反应，方程式用 ⇌。',
      reactants: [
        { formula: 'N₂', center: [110, 120], tag: [110, 170], atoms: [['N', -30, 0], ['N', 30, 0]], bonds: [[0, 1, 3]] },
        { formula: 'H₂', center: [305, 85], tag: [305, 130], atoms: [['H', -24, 0], ['H', 24, 0]], bonds: [[0, 1, 1]] },
        { formula: 'H₂', center: [315, 195], tag: [315, 240], atoms: [['H', -24, 0], ['H', 24, 0]], bonds: [[0, 1, 1]] },
        { formula: 'H₂', center: [300, 305], tag: [300, 350], atoms: [['H', -24, 0], ['H', 24, 0]], bonds: [[0, 1, 1]] }
      ],
      products: [
        { formula: 'NH₃', center: [690, 140], tag: [690, 218], atoms: [['N', 0, 0], ['H', -45, 32], ['H', 45, 32], ['H', 0, -48]], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1]] },
        { formula: 'NH₃', center: [880, 270], tag: [880, 348], atoms: [['N', 0, 0], ['H', -45, 32], ['H', 45, 32], ['H', 0, -48]], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1]] }
      ]
    },
    {
      id: 'methane-chlorination',
      title: '甲烷的氯代（第一步）',
      category: '取代反应 · 有机反应',
      reactantText: 'CH₄ + Cl₂',
      productText: 'CH₃Cl + HCl',
      arrowSymbol: '→',
      condition: '光照',
      conditionLines: ['光照'],
      insight: '光照下，Cl₂ 中的一个 Cl 原子取代 CH₄ 中的一个 H，生成 CH₃Cl 和 HCl。被取代下来的 H 与另一个 Cl 原子结合成 HCl；反应前后 C、H、Cl 原子数不变。',
      reactants: [
        { formula: 'CH₄', center: [110, 175], tag: [110, 255], atoms: [['C', 0, 0], ['H', -40, -38], ['H', 40, -38], ['H', -40, 38], ['H', 40, 38]], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]] },
        { formula: 'Cl₂', center: [320, 110], tag: [320, 164], atoms: [['Cl', -31, 0], ['Cl', 31, 0]], bonds: [[0, 1, 1]] }
      ],
      products: [
        { formula: 'CH₃Cl', center: [690, 170], tag: [690, 268], atoms: [['C', 0, 0], ['Cl', 50, 22], ['H', -44, -30], ['H', 38, -40], ['H', -16, 52]], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]] },
        { formula: 'HCl', center: [900, 122], tag: [900, 174], atoms: [['H', -26, 0], ['Cl', 30, 0]], bonds: [[0, 1, 1]] }
      ]
    }
  ];

  function expand(sideDefs) {
    var atoms = [], bonds = [], tags = [], next = 0;
    sideDefs.forEach(function (frag) {
      var base = next;
      frag.atoms.forEach(function (a) {
        var el = a[0];
        atoms.push({ elem: el, x: frag.center[0] + a[1], y: frag.center[1] + a[2], r: RADII[el] || 21, formula: frag.formula });
        next++;
      });
      (frag.bonds || []).forEach(function (b) {
        bonds.push({ a: base + b[0], b: base + b[1], order: b[2] || 1 });
      });
      tags.push({ text: frag.formula, x: frag.tag[0], y: frag.tag[1] });
    });
    return { atoms: atoms, bonds: bonds, tags: tags };
  }

  function fail(id, message) {
    throw new Error('REACTIONS 数据校验失败：' + id + '：' + message);
  }

  function permutations(list) {
    if (list.length <= 1) return [list.slice()];
    var out = [];
    list.forEach(function (item, i) {
      permutations(list.slice(0, i).concat(list.slice(i + 1))).forEach(function (tail) {
        out.push([item].concat(tail));
      });
    });
    return out;
  }

  // left / right 的键各自使用本侧原子表编号。原子的 from → to 轨迹也必须与
  // 右侧原子编号一致，否则等式右端的键会被画到错误的原子之间。
  // 组内配对先尽量保留反应物中已有的连接（再保留键级），然后让总位移平方和最小；
  // 仍并列时按右侧编号稳定打破平局。内置反应每种元素最多 6 个同种原子，穷举置换足够。
  function pairAtoms(left, right, leftBonds, rightBonds, id) {
    var orderByPair = {};
    rightBonds.forEach(function (b) {
      orderByPair[b.a < b.b ? b.a + '-' + b.b : b.b + '-' + b.a] = b.order;
    });
    var elements = [];
    left.atoms.forEach(function (a) {
      if (elements.indexOf(a.elem) === -1) elements.push(a.elem);
    });
    var optionGroups = elements.map(function (el) {
      var leftIndices = [], rightIndices = [];
      left.atoms.forEach(function (a, i) { if (a.elem === el) leftIndices.push(i); });
      right.atoms.forEach(function (a, i) { if (a.elem === el) rightIndices.push(i); });
      if (leftIndices.length !== rightIndices.length) fail(id, el + ' 原子无法一一配对');
      return permutations(rightIndices).map(function (perm) {
        return leftIndices.map(function (li, k) { return [li, perm[k]]; });
      });
    });
    var assignment = new Array(left.atoms.length);
    var best = null;

    function isBetter(cand, incumbent) {
      if (!incumbent) return true;
      if (cand.kept !== incumbent.kept) return cand.kept > incumbent.kept;
      if (cand.sameOrder !== incumbent.sameOrder) return cand.sameOrder > incumbent.sameOrder;
      if (Math.abs(cand.distSq - incumbent.distSq) > 1e-6) return cand.distSq < incumbent.distSq;
      for (var i = 0; i < cand.assign.length; i++) {
        if (cand.assign[i] !== incumbent.assign[i]) return cand.assign[i] < incumbent.assign[i];
      }
      return false;
    }

    function consider() {
      var kept = 0, sameOrder = 0, distSq = 0;
      leftBonds.forEach(function (b) {
        var key = assignment[b.a] < assignment[b.b]
          ? assignment[b.a] + '-' + assignment[b.b]
          : assignment[b.b] + '-' + assignment[b.a];
        if (Object.prototype.hasOwnProperty.call(orderByPair, key)) {
          kept++;
          if (orderByPair[key] === b.order) sameOrder++;
        }
      });
      left.atoms.forEach(function (a, i) {
        var t = right.atoms[assignment[i]];
        var dx = t.x - a.x, dy = t.y - a.y;
        distSq += dx * dx + dy * dy;
      });
      var cand = { kept: kept, sameOrder: sameOrder, distSq: distSq, assign: assignment.slice() };
      if (isBetter(cand, best)) best = cand;
    }

    function walk(groupIndex) {
      if (groupIndex === optionGroups.length) { consider(); return; }
      optionGroups[groupIndex].forEach(function (option) {
        option.forEach(function (pair) { assignment[pair[0]] = pair[1]; });
        walk(groupIndex + 1);
      });
    }
    walk(0);
    if (!best) fail(id, '没有可用的原子配对方案');
    return {
      targets: best.assign.map(function (ri) { return right.atoms[ri]; }),
      toIndex: best.assign,
      keptBonds: best.kept,
      sameOrderBonds: best.sameOrder
    };
  }

  var REACTIONS = RAW.map(function (raw) {
    var left = expand(raw.reactants);
    var right = expand(raw.products);
    var leftCount = {}, rightCount = {};
    left.atoms.forEach(function (a) { leftCount[a.elem] = (leftCount[a.elem] || 0) + 1; });
    right.atoms.forEach(function (a) { rightCount[a.elem] = (rightCount[a.elem] || 0) + 1; });
    Object.keys(leftCount).forEach(function (el) {
      if (leftCount[el] !== rightCount[el]) fail(raw.id, el + ' 原子不守恒（左 ' + leftCount[el] + '，右 ' + (rightCount[el] || 0) + '）');
    });
    Object.keys(rightCount).forEach(function (el) {
      if (!leftCount[el]) fail(raw.id, '生成物多出元素 ' + el);
    });

    // 配对结果同时决定原子的 from → to 轨迹和生成物键的逆映射。
    var pairing = pairAtoms(left, right, left.bonds, right.bonds, raw.id);
    var atoms = left.atoms.map(function (a, i) {
      var target = pairing.targets[i];
      return {
        elem: a.elem, r: a.r, from: [a.x, a.y], to: [target.x, target.y], toIndex: pairing.toIndex[i],
        fromFormula: a.formula, toFormula: target.formula
      };
    });

    var countOrder = [];
    left.atoms.forEach(function (a) { if (countOrder.indexOf(a.elem) === -1) countOrder.push(a.elem); });
    var counts = countOrder.map(function (el) { return { elem: el, count: leftCount[el] }; });

    // 键长必须为正数，键索引必须在范围内。
    [left.bonds, right.bonds].forEach(function (list) {
      list.forEach(function (b) {
        var pool = (list === left.bonds ? left.atoms : right.atoms);
        if (b.a === b.b || b.a < 0 || b.b < 0 || b.a >= pool.length || b.b >= pool.length) fail(raw.id, '存在越界或自环的化学键');
        if (!(b.order >= 1 && b.order <= 3)) fail(raw.id, '化学键级只能是 1、2 或 3');
      });
    });

    var out = {};
    Object.keys(raw).forEach(function (k) { out[k] = raw[k]; });
    out.atoms = atoms;
    out.leftAtoms = left.atoms;
    out.rightAtoms = right.atoms;
    out.bondsLeft = left.bonds;
    out.bondsRight = right.bonds;
    out.tagsLeft = left.tags;
    out.tagsRight = right.tags;
    out.counts = counts;
    out.atomCount = atoms.length;
    out.pairing = { keptBonds: pairing.keptBonds, sameOrderBonds: pairing.sameOrderBonds };
    out.equation = raw.reactantText + ' ' + raw.arrowSymbol + ' ' + raw.productText;
    return out;
  });

  window.REACTIONS = REACTIONS;
  window.REACTION_COLORS = COLORS;
  window.REACTION_TEXT_COLORS = TEXT_COLORS;
})();
