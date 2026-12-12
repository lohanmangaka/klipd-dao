import { defineConfig } from "hardhat/config";

export default defineConfig({
  solidity: {
    version: "0.8.39",
    settings: { optimizer: { enabled: true, runs: 200 }, viaIR: true, evmVersion: "cancun" },
  },
  networks: {
    hardhat: {
      type: "edr-simulated", chainId: 31337, hardfork: "cancun",
      accounts: { count: 32 },
    },
  },
});
