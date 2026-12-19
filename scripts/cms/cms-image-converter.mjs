// Bundled into the pinned CMS; no GitHub credentials are sent to this endpoint.
const statusHints = {
  401: "后台认证已失效，请刷新后台后重试。",
  403: "请求被拒绝，请确认正在使用正确的后台地址并已通过认证。",
  404: "当前部署没有提供图片转换接口。",
  405: "当前部署没有启用图片转换接口。",
  408: "上传超时，请重试。",
  413: "上传超过大小限制，请缩小图片后重试。",
  415: "转换接口只支持静态 JPEG 和 PNG；请检查图片的实际格式。",
  422: "无法读取图片，请检查文件是否损坏或像素数是否过大。",
  429: "图片转换服务繁忙，请稍后重试。",
};

const conversionFailures = new WeakMap();

export function recordImageConversionFailure(file, error) {
  conversionFailures.set(file, error instanceof Error ? error.message : "图片转换失败，原图未提交。");
}

export function getImageConversionFailure(file) {
  return conversionFailures.get(file);
}

export function createImageConverter({ fetchImpl = (...args) => fetch(...args), timeout = 65000 } = {}) {
  let tail = Promise.resolve();
  return function convert(file) {
    const task = tail.then(async () => {
      const signature = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      const png = [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => signature[i] === n);
      const jpeg = signature[0] === 255 && signature[1] === 216 && signature[2] === 255;
      const claimed = /\.(jpe?g|png)$/i.test(file.name) || /^image\/(jpeg|png)$/i.test(file.type);
      if (!png && !jpeg && !claimed) return file;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        const body = new FormData();
        body.append("file", file);
        let response;
        try {
          response = await fetchImpl("/api/admin/image-convert", {
            method: "POST", body, credentials: "same-origin", redirect: "error",
            cache: "no-store", signal: controller.signal,
          });
        } catch (cause) {
          const hint = controller.signal.aborted ? "图片转换超时，请重试。" : "无法连接图片转换接口，请检查网络或后台地址。";
          throw new Error(`${hint} 原图未提交。`, { cause });
        }
        if (!response.ok) {
          const hint = statusHints[response.status] ?? "请稍后重试；问题持续时请联系管理员。";
          throw new Error(`图片转换失败 (HTTP ${response.status})。${hint} 原图未提交。`);
        }
        if (response.headers.get("content-type")?.split(";")[0] !== "image/webp") {
          throw new Error("图片接口未返回 WebP；原图未提交。");
        }
        const blob = await response.blob();
        const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
        if (blob.size < 12 || String.fromCharCode(...bytes.slice(0, 4)) !== "RIFF" ||
            String.fromCharCode(...bytes.slice(8, 12)) !== "WEBP") {
          throw new Error("图片接口返回文件无效；原图未提交。");
        }
        const base = file.name.replace(/\.[^.]+$/, "") || "image";
        return new File([blob], `${base}.webp`, { type: "image/webp", lastModified: file.lastModified });
      } finally {
        clearTimeout(timer);
      }
    });
    // A failed conversion must reject its caller, but must not poison later uploads.
    tail = task.catch(() => {});
    return task;
  };
}
export const convertImage = createImageConverter();
