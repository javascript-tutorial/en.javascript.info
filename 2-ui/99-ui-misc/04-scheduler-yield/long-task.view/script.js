// one job, three modes: they differ only in how the job yields
const yields = {
  none: null,
  timeout: () => new Promise(resolve => setTimeout(resolve)),
  yield: () => globalThis.scheduler.yield()
};
const total = 400; // items in the job

const modes = document.querySelector('fieldset');
const bar = document.getElementById('bar');
const info = document.getElementById('info');
const clicks = document.getElementById('clicks');
const ticks = document.getElementById('ticks');
const log = document.getElementById('log');
let run = null; // the current or the last run

bar.max = total;
if (!globalThis.scheduler?.yield) {
  document.querySelector('[data-mode="yield"]').disabled = true;
  document.getElementById('notice').hidden = false;
}

modes.onclick = async function(event) {
  const button = event.target;
  if (!button.dataset.mode) return; // not a button
  // a click made during the last run waited for it to end: ignore it
  if (run && event.timeStamp < run.end) return;

  const yieldNow = yields[button.dataset.mode];
  run = { name: button.textContent, clicks: 0, wait: 0, ticks: 0 };
  run.start = performance.now();
  run.end = Infinity; // until the job is done
  modes.disabled = true;
  bar.value = 0;
  info.textContent = "Working...";
  showClicks();
  showTicks();
  // let the browser show the cleared state: wait for a frame, then yield
  await new Promise(resolve => requestAnimationFrame(resolve));
  await (yieldNow || yields.timeout)();

  // an interval timer, set only while the job runs
  const timer = setInterval(() => {
    run.ticks++;
    showTicks();
  }, 100);
  await processAll(yieldNow);
  clearInterval(timer);

  run.end = performance.now();
  showProgress(total, run.end - run.start);
  run.line = log.appendChild(document.createElement('div'));
  showClicks();
  modes.disabled = false;
};

document.getElementById('clickMe').onclick = function(event) {
  // count the clicks made during the run, even if handled after it
  const time = event.timeStamp; // when the click was made
  if (!run || time < run.start || time > run.end) return;
  run.clicks++;
  run.wait = Math.max(run.wait, performance.now() - time);
  showClicks();
};

async function processAll(yieldNow) {
  let deadline = performance.now() + 50;
  for (let i = 0; i < total; i++) {
    processItem();
    const now = performance.now();
    if (now >= deadline) { // about 50 ms have passed
      showProgress(i + 1, now - run.start);
      if (yieldNow) await yieldNow();
      deadline = performance.now() + 50;
    }
  }
}

function processItem() {
  // pretend work: about 5 ms
  const end = performance.now() + 5;
  while (performance.now() < end) {}
}

function showProgress(done, time) {
  bar.value = done;
  info.textContent = done + " of " + total + ", " + seconds(time);
}

function showTicks() {
  ticks.textContent = run.ticks;
}

function showClicks() {
  clicks.textContent = "Clicks: " + run.clicks +
    ", longest wait: " + Math.round(run.wait) + " ms";
  if (run.line) {
    run.line.textContent = run.name + ": " +
      seconds(run.end - run.start) + ". " + clicks.textContent +
      ". Interval timer ticks: " + run.ticks;
    log.scrollTop = log.scrollHeight;
  }
}

function seconds(ms) {
  return (ms / 1000).toFixed(1) + " s";
}
