import { z } from "zod";
import { WORKERS } from "@uk-data-atlas/datasets/standing";
import { envelopeSchema } from "../contract/envelopeSchema";
import { standingMetadata } from "./standingMetadata";

const place = z.looseObject({
	from: z.number().min(0).max(100),
	to: z.number().min(0).max(100),
	estimate: z.number().min(0).max(100).optional(),
});
const among = z.looseObject({
	ages: z.string(),
	place,
	summary: z.string(),
});
const payAmong = among.extend({ typicalPay: z.number() });
const source = z.looseObject({
	title: z.string(),
	publisher: z.string(),
	period: z.string(),
	coverage: z.string(),
	population: z.string(),
	url: z.string(),
	licence: z.looseObject({ name: z.string(), url: z.string() }),
});

const standing = z.looseObject({
	age: z.number().int().optional(),
	pay: z
		.looseObject({
			amount: z.number(),
			employees: z.enum(WORKERS),
			amongEmployees: payAmong,
			amongAge: payAmong.optional(),
			amongTaxpayers: z.looseObject({ place, summary: z.string() }),
		})
		.optional(),
	wealth: z
		.looseObject({
			amount: z.number(),
			amongEveryone: among,
			amongAge: among.optional(),
		})
		.optional(),
	sources: z.looseObject({
		pay: source.optional(),
		taxpayers: source.optional(),
		wealth: source.optional(),
	}),
	note: z.string(),
});

const ok = standingMetadata.responses[200];

export const standingContract = {
	...standingMetadata,
	method: "get",
	path: "/standing",
	responses: {
		...standingMetadata.responses,
		200: {
			...ok,
			content: {
				"application/json": {
					...ok.content["application/json"],
					schema: envelopeSchema(standing),
				},
			},
		},
	},
} as const;
