import * as THREE from "three";
import tree from "../assets/tree.webp";
import palm from "../assets/palm.webp";
import pine from "../assets/pine.webp";
import bromo from "../assets/bromo.webp";
import peaks from "../assets/peaks.webp";
import hills from "../assets/hills.webp";
import ornament from "../assets/ornament.webp";
import crowd from "../assets/crowd.webp";
import school from "../assets/school.webp";
import grass from "../assets/grass.webp";
import sand from "../assets/sand.webp";
import ash from "../assets/ash.webp";
import paver from "../assets/paver.webp";
import snow from "../assets/snow.webp";
import rock from "../assets/rock.webp";
import asphalt from "../assets/asphalt.webp";
import sky1 from "../assets/sky1.webp";
import sky2 from "../assets/sky2.webp";
import sky3 from "../assets/sky3.webp";
import sky4 from "../assets/sky4.webp";
import sky5 from "../assets/sky5.webp";

export const urls = {
  tree, palm, pine, bromo, peaks, hills, ornament, crowd, school,
  grass, sand, ash, paver, snow, rock, asphalt, sky1, sky2, sky3, sky4, sky5,
};
export type AssetName = keyof typeof urls;

const REPEAT: AssetName[] = ["grass", "sand", "ash", "paver", "snow", "rock", "asphalt", "crowd", "school"];
const MIRROR: AssetName[] = ["bromo", "peaks", "hills"];

export interface Assets {
  img: Record<AssetName, HTMLImageElement>;
  tex: Record<AssetName, THREE.Texture>;
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error("Gagal memuat gambar"));
    i.src = src;
  });
}

export async function loadAssets(onProgress: (p: number) => void): Promise<Assets> {
  const names = Object.keys(urls) as AssetName[];
  const img = {} as Assets["img"];
  const tex = {} as Assets["tex"];
  let done = 0;
  await Promise.all(
    names.map(async (n) => {
      img[n] = await loadImage(urls[n]);
      const t = new THREE.Texture(img[n]);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      if (REPEAT.includes(n)) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      if (MIRROR.includes(n)) t.wrapS = THREE.MirroredRepeatWrapping;
      if (n.startsWith("sky")) {
        t.wrapS = THREE.RepeatWrapping;
        t.generateMipmaps = false;
        t.minFilter = THREE.LinearFilter;
      }
      t.needsUpdate = true;
      tex[n] = t;
      onProgress(++done / names.length);
    })
  );
  return { img, tex };
}
