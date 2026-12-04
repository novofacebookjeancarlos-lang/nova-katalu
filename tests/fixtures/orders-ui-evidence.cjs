// Screenshot, screencast and accessibility evidence kept separate from journey assertions.
const {mkdir,writeFile} = require("node:fs/promises");
const path = require("node:path");
const axe = require("axe-core");
const assert = require("node:assert/strict");

async function capture(page, label, width) {
  if (!process.env.ORDER_EVIDENCE) return;
  await page.screenshot({ path: path.join(process.env.ORDER_EVIDENCE, label + "-" + width + ".png"), animations: "disabled" });
}

async function record(page, width, name = "orders") {
  if (!process.env.ORDER_EVIDENCE || process.env.ORDER_BASELINE || ![390, 1440].includes(width)) return async () => {};
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on("Page.screencastFrame", event => {
    void cdp.send("Page.screencastFrameAck", { sessionId: event.sessionId }).catch(() => {});
    frames.push(event);
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 78, maxWidth: 1120, maxHeight: 850, everyNthFrame: 1 });
  return async () => {
    await cdp.send("Page.stopScreencast");
    const folder = path.join(process.env.ORDER_EVIDENCE, "frames-" + name + "-" + width);
    await mkdir(folder, { recursive: true });
    const manifest = [];
    for (const [index, frame] of frames.entries()) {
      const filename = index + ".jpg";
      await writeFile(path.join(folder, filename), Buffer.from(frame.data, "base64"));
      const duration = (frames[index + 1]?.metadata.timestamp ?? frame.metadata.timestamp + .65) - frame.metadata.timestamp;
      manifest.push("file '" + filename + "'", "duration " + Math.max(.016, duration));
    }
    if (frames.length) manifest.push("file '" + (frames.length - 1) + ".jpg'");
    await writeFile(path.join(folder, "frames.txt"), manifest.join("\n"));
  };
}

async function checkAccessibility(page) {
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => (await axe.run()).violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })));
  assert.deepEqual(violations, []);
}


module.exports = {capture, record, checkAccessibility};
