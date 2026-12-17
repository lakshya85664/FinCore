import Redis from "ioredis";

import {
  workerRedisUrl,
} from "../config/worker";


export function createProducerConnection() {

  return new Redis(workerRedisUrl, {

    maxRetriesPerRequest: 1,

    enableOfflineQueue: false,

    connectTimeout: 5000,

  });
}


export function createWorkerConnection() {

  return new Redis(workerRedisUrl, {

    maxRetriesPerRequest: null,

    connectTimeout: 5000,

  });
}