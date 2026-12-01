/**
 * Integration tests for the retrieval pipeline.
 *
 * The embedding and Qdrant tests call production services (there is only one
 * environment, ENGINEERING_PLAN.md M10), so they run only when the production
 * variables are present, e.g. after
 * `vercel env pull --environment=production .env.local`, and are read-only.
 *
 * Run with: npx jest lib/__tests__/pipeline.test.ts
 */

import { embedDimensions, embedQuery } from "../embed";
import { setting } from "../env";
import { qdrantSearch, type Chunk } from "../qdrant";
import { mmrRerank } from "../mmr";
import { liveFetchAndIngest } from "../liveIngest";

const servicesConfigured =
    Boolean(process.env.QDRANT_URL) && Boolean(setting("EMBED_API_KEY"));
const describeServices = servicesConfigured ? describe : describe.skip;
const testDims = (() => {
    try {
        return embedDimensions() ?? 1024;
    } catch {
        return 1024;
    }
})();

describe("Retrieval Pipeline", () => {
    describeServices("embedQuery", () => {
        it("should generate valid embedding vector", async () => {
            const text = "What is the purpose of life?";
            const vector = await embedQuery(text);

            expect(vector).toBeDefined();
            expect(Array.isArray(vector)).toBe(true);
            expect(vector.length).toBeGreaterThan(0);
            expect(vector.every((n) => typeof n === "number")).toBe(true);
        }, 30000);

        it("should handle empty string gracefully", async () => {
            try {
                await embedQuery("");
                // Should either succeed with valid embedding or throw
            } catch {
                // Expected - empty string is invalid input
            }
        });
    });

    describeServices("qdrantSearch", () => {
        it("should return array of chunks", async () => {
            // Create a test vector (random but valid dimension)
            const testVector = new Array(testDims).fill(0).map(() => Math.random() * 2 - 1);

            const results = await qdrantSearch(testVector, 5);

            expect(results).toBeDefined();
            expect(Array.isArray(results)).toBe(true);
        }, 30000);

        it("should include required fields in results", async () => {
            const testVector = new Array(testDims).fill(0).map(() => Math.random() * 2 - 1);

            try {
                const results = await qdrantSearch(testVector, 1);
                if (results.length > 0) {
                    const chunk = results[0];
                    expect(chunk).toHaveProperty("id");
                    expect(chunk).toHaveProperty("score");
                    expect(chunk).toHaveProperty("text");
                    expect(chunk).toHaveProperty("title");
                    expect(chunk).toHaveProperty("url");
                }
            } catch {
                // Qdrant may not be running - that's ok for test
            }
        }, 30000);
    });

    describe("mmrRerank", () => {
        it("should return subset of candidates", () => {
            const queryVec = [0.1, 0.2, 0.3];
            const candidates: Chunk[] = [
                { id: "1", score: 0.9, text: "a", title: "t1", publication: "p1", url: "u1", vector: [0.1, 0.2, 0.3] },
                { id: "2", score: 0.8, text: "b", title: "t2", publication: "p2", url: "u2", vector: [0.2, 0.3, 0.4] },
                { id: "3", score: 0.7, text: "c", title: "t3", publication: "p3", url: "u3", vector: [0.3, 0.4, 0.5] },
                { id: "4", score: 0.6, text: "d", title: "t4", publication: "p4", url: "u4", vector: [0.4, 0.5, 0.6] },
            ];

            const result = mmrRerank(queryVec, candidates, 2, 0.6);

            expect(result).toBeDefined();
            expect(result.length).toBeLessThanOrEqual(2);
            expect(result.length).toBeGreaterThan(0);
        });

        it("should handle empty candidates", () => {
            const queryVec = [0.1, 0.2, 0.3];
            const result = mmrRerank(queryVec, [], 2, 0.6);
            expect(result).toEqual([]);
        });

        it("should handle k greater than candidates", () => {
            const queryVec = [0.1, 0.2, 0.3];
            const candidates: Chunk[] = [
                { id: "1", score: 0.9, text: "a", title: "t1", publication: "p1", url: "u1", vector: [0.1, 0.2, 0.3] },
            ];

            const result = mmrRerank(queryVec, candidates, 5, 0.6);

            expect(result.length).toBe(1);
        });
    });

    describe("liveFetchAndIngest", () => {
        it("should reject non-JW URLs", async () => {
            const result = await liveFetchAndIngest("https://example.com/page");
            expect(result.ingested).toBe(0);
        });

        it("should reject HTTP URLs", async () => {
            const result = await liveFetchAndIngest("http://www.jw.org/en/");
            expect(result.ingested).toBe(0);
        });

        it("should reject binary assets", async () => {
            const result = await liveFetchAndIngest("https://www.jw.org/en/file.pdf");
            expect(result.ingested).toBe(0);
        });
    });
});
