{
  description = "ClawGuard - zero-dependency security scanner for AI agent infrastructure";
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      forAllSystems = nixpkgs.lib.genAttrs systems;
    in
    {
      packages = forAllSystems (system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
        in
        {
          default = pkgs.stdenvNoCC.mkDerivation {
            pname = "clawguard";
            version = "0.13.0";
            src = self;
            nativeBuildInputs = [ pkgs.makeWrapper ];
            installPhase = ''
              runHook preInstall
              mkdir -p $out/share/clawguard $out/bin
              cp -R bin src package.json $out/share/clawguard/
              makeWrapper ${pkgs.nodejs_22}/bin/node $out/bin/clawguard $out/share/clawguard/bin/clawguard.js
              makeWrapper ${pkgs.nodejs_22}/bin/node $out/bin/clawguard-mcp $out/share/clawguard/bin/clawguard-mcp.js
              runHook postInstall
            '';
            meta = with pkgs.lib; {
              description = "Security scanner for AI agent harnesses, MCP servers, and skills";
              homepage = "https://apatheticmioz.github.io/clawguard/";
              license = licenses.mit;
              platforms = platforms.unix;
            };
          };
        });

      devShells = forAllSystems (system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
        in
        {
          default = pkgs.mkShell { packages = [ pkgs.nodejs_22 ]; };
        });
    };
}
