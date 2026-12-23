import { historyChart, type HistoryChart } from "@/lib/history/charts";
import type { TopicSlug } from "./topicList";

export type TopicRanking = {
	/** The ranked map its areas come from. */
	map: string;
	title: string;
	/** What the figure counts, and when. */
	about: string;
	/** The ranking's extra column to rank by, in place of its main value. */
	column?: string;
	/** The places whose areas are ranked together, each with a full ranking. */
	places: readonly string[];
};

export type Topic = {
	title: string;
	/** What a search result says about the page. */
	description: string;
	chart: HistoryChart;
	rankings: readonly TopicRanking[];
	/** What the words on the page mean, in plain English. */
	meanings: readonly { term: string; meaning: string }[];
};

export const TOPICS: Readonly<Record<TopicSlug, Topic>> = {
	"house-prices": {
		title: "House prices in the UK",
		description:
			"The average UK house price since 1968, and the most and least expensive areas in England and Wales, from official figures.",
		chart: historyChart("house-prices"),
		rankings: [
			{
				map: "house-price",
				title: "Price of a home, by ward",
				about: "The middle price paid, in the year to March 2023.",
				places: ["england", "wales"],
			},
			{
				map: "housing-affordability",
				title: "Prices against pay, by council",
				about: "How many years of full-time pay a home costs, in 2025.",
				places: ["england", "wales"],
			},
		],
		meanings: [
			{
				term: "Average price",
				meaning:
					"From the UK House Price Index, which allows for different kinds of homes selling from month to month.",
			},
			{
				term: "Middle price (median)",
				meaning:
					"Half of homes sold for more and half for less, so a few very expensive sales do not move it.",
			},
			{
				term: "Prices against pay",
				meaning:
					"The middle price of a home divided by the middle full-time salary, before tax, of the people living there. At 10×, a home costs ten years of pay.",
			},
			{
				term: "Ward",
				meaning:
					"The area that elects a few local councillors, usually several thousand people. The newest prices we have for wards are for the year to March 2023.",
			},
		],
	},
	crime: {
		title: "Crime in England and Wales",
		description:
			"Recorded crime in England and Wales since 2003, and the areas with the highest and lowest crime rates, from official figures.",
		chart: historyChart("crime"),
		rankings: [
			{
				map: "crime",
				title: "Recorded crime, by council",
				about: "Crimes per 1,000 residents, in the year to March 2026.",
				column: "Per 1,000 residents",
				places: ["england", "wales"],
			},
			{
				map: "burglary",
				title: "Burglary, by council",
				about: "Burglaries of homes and businesses per 1,000 residents, in the year to March 2026.",
				places: ["england", "wales"],
			},
		],
		meanings: [
			{
				term: "Recorded crime",
				meaning:
					"Crimes the police know about and write down. Fraud is not included. It misses crimes nobody reports.",
			},
			{
				term: "Crime Survey",
				meaning:
					"Asks people whether they have been a victim, reported or not. It found 4.4 million crimes in the year to June 2026, down from 19.8 million in 1995, fraud not included.",
			},
			{
				term: "Per 1,000 residents",
				meaning:
					"Lets big and small places be compared. City centres come out high, because crimes against workers and visitors count but only residents are divided by.",
			},
			{
				term: "Missing areas",
				meaning:
					"Dartford, Gravesham, Maidstone, Medway, Tonbridge and Malling, and Tunbridge Wells have no figures for this year. Cumbria is missing from the list of all crime.",
			},
		],
	},
};
