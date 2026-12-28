// 楽譜の描き方のテスト(ブラウザ不要): 符頭・休符・連桁・3連符が重ならず、ふつうの譜面の書き方になっているか
// 使い方: node test/render.test.js
const fs = require("fs"), vm = require("vm"), path = require("path");
const ctx = { console }; vm.createContext(ctx);
for (const n of ["model.js", "render.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "src", n), "utf8").replace(/\nif \(typeof module !== "undefined"\) \{[\s\S]*?\n\}\n/g, "\n"), ctx, { filename: n });
const R = code => vm.runInContext(code, ctx);
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log("NG:", m); } else console.log("ok:", m); };

// 1) 2度で重なる符頭(クラッシュ+ハイハット、ライド+ハイタム)は符幹の反対側にずらす
R(`var sc = newScore(); var m = sc.measures[0];
  toggleNote(m, "crash", 0, 48, false); toggleNote(m, "hh_close", 0, 48, false);
  toggleNote(m, "ride", 48, 48, false); toggleNote(m, "hi_tom", 48, 48, false);
  toggleNote(m, "snare", 96, 48, false); toggleNote(m, "hh_close", 96, 48, false);
  var r1 = buildScoreSvg(sc);`);
const heads = R("r1.heads.filter(h => h.m === 0)"), at = (t, k) => heads.find(h => h.t === t && h.inst === k);
ok(at(0, "crash").x > at(0, "hh_close").x + 6, "クラッシュとハイハットが重ならない(上の音が右へ)");
ok(at(48, "ride").x > at(48, "hi_tom").x + 6, "ライドとハイタムが重ならない(上の音が右へ)");
ok(at(96, "snare").x === at(96, "hh_close").x, "離れた音(スネア+ハイハット)はずらさない");
ok(R(`(() => { const o = chordHeadOffsets(["kick", "low_tom"], false); return o.kick === 0 && o.low_tom === 0; })()`), "3度以上離れた和音はずらさない");
ok(R(`(() => { const o = chordHeadOffsets(["snare", "low_tom", "kick"], false); return o.snare === 0 && o.low_tom === 0 && o.kick === 0; })()`), "下向きでも離れていればずらさない");
ok(R(`(() => { const o = chordHeadOffsets(["hh_close", "ride"], false); return o.hh_close === 0 && o.ride < 0; })()`), "下向きの符幹では下の音を左へ");

// 2) 2声(キック)の休符は、1声(スネア)の符頭と重ならないよう下へずらす
R(`var m2 = newMeasure("4/4"); [0, 24, 48, 72, 96, 120, 144, 168].forEach(t => toggleNote(m2, "hh_close", t, 24, false));
  toggleNote(m2, "snare", 48, 24, false); toggleNote(m2, "snare", 144, 24, false); toggleNote(m2, "kick", 0, 24, false); toggleNote(m2, "kick", 96, 24, false);`);
ok(R(`(() => { const top = 100, sn = top + INSTRUMENTS.snare.h * LAYOUT.S / 2;
  const boxes = [{ x0: 194, x1: 206, y0: sn - 4, y1: sn + 4 }];
  const e = { t: 48, d: 48, tup: false }, dy = restShift(200, top, "down", e, boxes), b = restBox(200, top, "down", e, dy);
  return dy > 0 && b.y0 >= sn + 4 + REST_GAP && (b.y0 + b.y1) / 2 <= top + 4.6 * LAYOUT.S; })()`), "スネアの下の4分休符は、スネアとすき間があく所まで下がる(中心は最下線+0.6スペース以内)");
ok(R(`(() => { const top = 100, lt = top + INSTRUMENTS.low_tom.h * LAYOUT.S / 2;
  const boxes = [{ x0: 194, x1: 206, y0: lt - LAYOUT.OVAL_RY, y1: lt + LAYOUT.OVAL_RY }];
  const e = { t: 48, d: 48, tup: false }, dy = restShift(200, top, "down", e, boxes), b = restBox(200, top, "down", e, dy);
  return b.y0 - 1.2 >= lt + LAYOUT.OVAL_RY + 1.5 && (b.y0 + b.y1) / 2 <= top + 4.6 * LAYOUT.S; })()`), "フロアタムの下の4分休符も、見た目で符頭に接しない(中心は最下線+0.6スペース以内)");
ok(R(`(() => { const top = 100, sn = top + INSTRUMENTS.snare.h * LAYOUT.S / 2;
  const boxes = [{ x0: 194, x1: 206, y0: sn - LAYOUT.OVAL_RY, y1: sn + LAYOUT.OVAL_RY }];
  const e = { t: 24, d: 24, tup: false }, dy = restShift(200, top, "down", e, boxes), b = restBox(200, top, "down", e, dy);
  return b.y0 >= sn + LAYOUT.OVAL_RY + REST_GAP && (b.y0 + b.y1) / 2 <= top + 4.6 * LAYOUT.S; })()`), "スネアの下の8分休符も、すき間をあけて五線の近くに置く");
ok(R(`restShift(200, 100, "down", { t: 0, d: 24, tup: false }, [{ x0: 300, x1: 310, y0: 100, y1: 140 }]) === 0`), "離れた所の音符には反応しない");
ok(R(`restShift(200, 100, "down", { t: 0, d: 24, tup: false }, []) === 0`), "1つの声部だけなら休符は動かさない");

// 3) 4/4 の連桁: 8分だけなら2拍まとめる、16分が混じる拍は拍ごとに分ける
const groups = code => R(`(() => { const m = newMeasure("4/4"); ${code}; return beamGroups(fillRests(m.up, 192, 48), 48, 192).map(g => g.map(e => e.t).join("-")).join("|"); })()`);
ok(groups(`[0, 24, 48, 72].forEach(t => toggleNote(m, "snare", t, 24, false))`) === "0-24-48-72", "8分4つは2拍まとめて1本");
ok(groups(`[[0,12],[12,12],[24,24],[48,24],[72,12],[84,12]].forEach(([t,d]) => toggleNote(m, "snare", t, d, false))`) === "0-12-24|48-72-84", "16分が混じると拍ごとに分ける");

// 4) 3連符の組: 長さで区切る
const tup = arr => R(`tupletGroups(${JSON.stringify(arr.map(([t, d]) => ({ t, d, tup: true, rest: false, i: ["snare"] })))}).map(g => g.map(e => e.t).join("-")).join("|")`);
ok(tup([[0, 16], [16, 16], [32, 16], [48, 16], [64, 16], [80, 16]]) === "0-16-32|48-64-80", "8分3連は1拍ずつ");
ok(tup([[0, 32], [32, 32], [64, 32]]) === "0-32-64", "4分3連は2拍で1組");
ok(tup([[0, 32], [32, 16], [48, 32], [80, 16]]) === "0-32|48-80", "4分3連+8分3連(スイング)は1拍ずつ");
ok(tup([[0, 8], [8, 8], [16, 8], [24, 8], [32, 8], [40, 8]]) === "0-8-16|24-32-40", "16分3連は半拍ずつ");

// 5) 連桁でまとまらない3連符(4分3連)には括弧をつける
R(`var sc5 = newScore(); var m5 = sc5.measures[0]; [0, 32, 64].forEach(t => toggleNote(m5, "snare", t, 32, true)); [96, 112, 128].forEach(t => toggleNote(m5, "snare", t, 16, true));
  var svg5 = buildScoreSvg(sc5).svg;`);
const threes = (R("svg5").match(/>3<\/text>/g) || []).length, brackets = (R("svg5").match(/stroke-width="1.1" fill="none"\/><text[^>]*>3</g) || []).length;
ok(threes === 2 && brackets === 1, `4分3連は括弧つき・連桁の8分3連は数字だけ (3の数=${threes}, 括弧=${brackets})`);

// 6) ゴースト・装飾音は、隣の音符と重ならないだけの間隔をとる
R(`var sc6 = newScore(); var m6 = sc6.measures[0]; for (let t = 0; t < 192; t += 12) { toggleNote(m6, "snare", t, 12, false); m6.up[m6.up.length - 1].gh = true; }
  var L6 = layoutScore(sc6), it6 = L6.measures[0];`);
ok(R("12 * it6.ppt") >= R("LAYOUT.MIN_GAP_PX + 14"), "括弧つき16分が並んでも重ならない間隔 (" + R("(12 * it6.ppt).toFixed(1)") + "px)");
R(`var sc7 = newScore(); var m7 = sc7.measures[0]; toggleNote(m7, "snare", 0, 48, false); m7.up[0].dr = true; var it7 = layoutScore(sc7).measures[0];`);
ok(R("it7.lead") >= 20, "小節の頭のドラッグ(装飾音)の分だけ、小節線から離す");

// 7) 混み合った長い小節でも用紙の幅に収まる
R(`var sc8 = newScore(); sc8.measures = [newMeasure("7/4")]; for (let t = 0; t < 336; t += 12) { toggleNote(sc8.measures[0], "snare", t, 12, false); sc8.measures[0].up[sc8.measures[0].up.length - 1].gh = true; }
  var L8 = layoutScore(sc8);`);
ok(R("L8.measures.every(m => m.x0 + m.w <= LAYOUT.PAGE_W - LAYOUT.MARGIN + 1)"), "7/4 の括弧つき16分でも用紙に収まる");

console.log(fail ? "FAILED" : "ALL PASSED"); process.exit(fail ? 1 : 0);
