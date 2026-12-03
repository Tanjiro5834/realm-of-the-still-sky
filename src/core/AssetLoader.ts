import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

export class AssetLoader {
  private readonly gltfLoader = new GLTFLoader();
  private readonly textureLoader = new THREE.TextureLoader();

  public loadGLTF(url: string): Promise<GLTF> {
    return this.gltfLoader.loadAsync(url);
  }

  public async loadTexture(url: string): Promise<THREE.Texture> {
    const tex = await this.textureLoader.loadAsync(url);
    tex.anisotropy = 1; 
    tex.generateMipmaps = true;
    return tex;
  }
}