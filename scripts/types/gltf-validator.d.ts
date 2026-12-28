declare module "gltf-validator" {
  export interface GltfValidatorMessage {
    readonly code: string;
    readonly message: string;
    readonly severity: number;
    readonly pointer?: string;
  }

  export interface GltfValidatorReport {
    readonly issues: {
      readonly numErrors: number;
      readonly numWarnings: number;
      readonly messages: readonly GltfValidatorMessage[];
    };
  }

  export function validateBytes(data: Uint8Array): Promise<GltfValidatorReport>;
}
