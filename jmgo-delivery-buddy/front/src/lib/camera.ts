import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";

export async function takeReceiptPhoto(origen: "camera" | "gallery" = "camera"): Promise<File> {
  const galeria = origen === "gallery";
  if (Capacitor.isNativePlatform()) {
    let photo;
    try {
      photo = await Camera.getPhoto({
        quality: 60,
        width: 1280,
        resultType: CameraResultType.Uri,
        source: galeria ? CameraSource.Photos : CameraSource.Camera,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (/cancel/i.test(message)) throw new Error("No se eligió foto");
      throw error;
    }
    const src = photo.webPath || (photo.path ? Capacitor.convertFileSrc(photo.path) : "");
    if (!src) throw new Error("No se pudo tomar la foto");
    const blob = await (await fetch(src)).blob();
    return new File([blob], "comprobante.jpg", { type: blob.type || "image/jpeg" });
  }
  if (!galeria) return captureFromCamera();
  return pickImageFile();
}

function pickImageFile(): Promise<File> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) reject(new Error("No se eligió foto"));
      else resolve(file);
    };
    input.click();
  });
}

function captureFromCamera(): Promise<File> {
  return new Promise((resolve, reject) => {
    const media = navigator.mediaDevices;
    if (!media?.getUserMedia) {
      reject(new Error("No se pudo abrir la cámara"));
      return;
    }

    const overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;inset:0;z-index:80;display:flex;flex-direction:column;background:#111";
    const video = document.createElement("video");
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.style.cssText = "min-height:0;width:100%;flex:1;object-fit:cover;background:#000";
    const bar = document.createElement("div");
    bar.style.cssText = "display:flex;align-items:center;justify-content:space-between;padding:16px 20px";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancelar";
    cancel.style.cssText = "border:0;background:transparent;color:#fff;font:700 16px sans-serif";
    const shutter = document.createElement("button");
    shutter.type = "button";
    shutter.setAttribute("aria-label", "Tomar foto");
    shutter.style.cssText = "width:64px;height:64px;border-radius:999px;border:4px solid #fff;background:transparent";
    bar.append(cancel, shutter);
    overlay.append(video, bar);
    document.body.append(overlay);

    let stream: MediaStream | null = null;
    const close = () => {
      stream?.getTracks().forEach((track) => track.stop());
      overlay.remove();
    };
    const fail = (error: unknown) => {
      close();
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        reject(new Error("Permiso de cámara denegado"));
        return;
      }
      reject(error instanceof Error ? error : new Error("No se pudo abrir la cámara"));
    };

    cancel.onclick = () => {
      close();
      reject(new Error("No se eligió foto"));
    };
    shutter.onclick = () => {
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (!width || !height) return;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d")?.drawImage(video, 0, 0);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            fail(new Error("No se pudo tomar la foto"));
            return;
          }
          close();
          resolve(new File([blob], "comprobante.jpg", { type: "image/jpeg" }));
        },
        "image/jpeg",
        0.7,
      );
    };

    media
      .getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" } } })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "NotAllowedError") throw error;
        return media.getUserMedia({ audio: false, video: true });
      })
      .then((opened) => {
        stream = opened;
        video.srcObject = opened;
        return video.play();
      })
      .catch(fail);
  });
}
