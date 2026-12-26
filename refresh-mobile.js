"use strict";

const statusMessage = document.querySelector("#refresh-status");
const retryButton = document.querySelector("#refresh-retry");
const launch = document.querySelector("#refresh-open");
const fragment = /^#pair=[A-Za-z0-9_-]{43}$/.test(location.hash) ? location.hash : "";
launch.href = "/" + fragment;
if (fragment) history.replaceState(null, "", location.pathname + location.search);

function activated(worker) {
  return new Promise((resolve, reject) => {
    function finish(error) {
      clearTimeout(timer);
      worker.removeEventListener("statechange", check);
      if (error) reject(error);
      else resolve();
    }
    function check() {
      if (worker.state === "activated") finish();
      if (worker.state === "redundant") finish(new Error("新版资源下载中断，请重试。"));
    }
    const timer = setTimeout(() => finish(new Error("新版页面还没有准备好，请重试。")), 25_000);
    worker.addEventListener("statechange", check);
    check();
  });
}

async function refreshMobile() {
  retryButton.hidden = true;
  statusMessage.textContent = "正在检查加密中转和新版页面…";
  try {
    const response = await fetch("/sync/snapshot", {cache: "no-store", signal: AbortSignal.timeout(12_000)});
    if (response.status !== 401 || (await response.json()).error !== "Unauthorized") {
      throw new Error("当前网络没有收到加密中转的正常响应。请切换 Wi-Fi 或流量后再试。");
    }
    statusMessage.textContent = "加密中转可以访问。正在更新应用页面…";
    if (navigator.serviceWorker) {
      const existing = await navigator.serviceWorker.getRegistration("/");
      const registration = existing ? await existing.update() : await navigator.serviceWorker.register("/service-worker.js");
      const worker = registration.installing || registration.waiting || registration.active;
      if (worker && worker.state !== "activated") await activated(worker);
    }
    statusMessage.textContent = fragment ? "已检查页面更新。打开工作台后，点「连接设备」完成手机配对。"
      : "已检查页面更新。打开工作台后，可以在「手机同步」查看配对状态。";
    launch.hidden = false;
  } catch (error) {
    statusMessage.textContent = error.name === "TypeError" || error.name === "TimeoutError"
      ? "这个网络暂时连不上中转。手机里的记录保留，请切换 Wi-Fi 或流量后重试。"
      : error.message;
    retryButton.hidden = false;
  }
}

retryButton.addEventListener("click", refreshMobile);
void refreshMobile();
