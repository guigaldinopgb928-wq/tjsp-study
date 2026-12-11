export type PrivateAsset={sha256:string;size:number;blobPath:string};
export function privateAsset(path:string,manifest:Record<string,PrivateAsset>,expectedSha?:string):PrivateAsset;
export function byteRange(value:string|null,size:number):{start:number;end:number}|false|null;
