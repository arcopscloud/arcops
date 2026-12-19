"use client";

import { useEffect, useState } from "react";
import {
  clearGatewayUrl,
  GATEWAY_CHANGED_EVENT,
  getGatewayUrl,
  setGatewayUrl,
} from "@/config";

export function useGatewayUrl() {
  const [gatewayUrl, setState] = useState<string>("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => {
      setState(getGatewayUrl());
      setReady(true);
    };
    sync();
    window.addEventListener(GATEWAY_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(GATEWAY_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return {
    gatewayUrl,
    ready,
    hasUrl: Boolean(gatewayUrl),
    updateGatewayUrl: setGatewayUrl,
    resetGatewayUrl: clearGatewayUrl,
  };
}

