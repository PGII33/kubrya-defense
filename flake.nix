{
  description = "Kubrya Defense";
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  outputs = { nixpkgs, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" ];
      each = nixpkgs.lib.genAttrs systems;
    in {
      devShells = each (s: let pkgs = nixpkgs.legacyPackages.${s}; in {
        default = pkgs.mkShell { packages = [ pkgs.nodejs ]; };
      });
    };
}
