import {
	type Finding,
	HOUSE_PRICE_FINDING,
	LIFE_EXPECTANCY_FINDING,
} from "@/lib/discover/findings";
import { historyChart, type HistoryChart } from "@/lib/history/charts";
import type { InDepthSlug } from "./topicList";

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
	/** What Discover has found in its figures. */
	findings?: readonly Finding[];
	rankings: readonly TopicRanking[];
	/** What the words on the page mean, in plain English. */
	meanings: readonly { term: string; meaning: string }[];
};

export const TOPICS: Readonly<Record<InDepthSlug, Topic>> = {
	population: {
		title: "Population of the UK",
		description:
			"The UK population since 1971, and the council areas that are biggest, smallest, growing and shrinking, from official figures.",
		chart: historyChart("population"),
		rankings: [
			{
				map: "population-growth",
				title: "Population growth, by council",
				about: "How much the number of residents changed between mid-2014 and mid-2024.",
				places: ["united-kingdom"],
			},
			{
				map: "population",
				title: "Residents, by council",
				about: "People living in each area in mid-2024.",
				places: ["united-kingdom"],
			},
		],
		meanings: [
			{
				term: "Population",
				meaning:
					"Everyone who usually lives in a place, whatever their age or nationality. Short-term visitors are not counted.",
			},
			{
				term: "Mid-year estimate",
				meaning:
					"The number of residents on 30 June. It starts from a census, then adds births and people moving in, and takes off deaths and people moving out.",
			},
			{
				term: "Growth",
				meaning:
					"The change as a share of the people who lived there at the start. A place with few residents can grow by a large percentage by adding a few thousand people.",
			},
			{
				term: "Different years",
				meaning:
					"The UK figure is newer than the figures for council areas, which take longer to work out.",
			},
		],
	},
	pay: {
		title: "Pay in the UK",
		description:
			"Average weekly pay since 2000, before and after inflation, and the areas of Great Britain with the highest and lowest pay, from official figures.",
		chart: historyChart("pay"),
		rankings: [
			{
				map: "income",
				title: "Pay, by where people live",
				about: "Middle yearly pay before tax of employees living in each area, in 2025.",
				places: ["england", "wales", "scotland"],
			},
			{
				map: "workplace-income",
				title: "Pay, by where people work",
				about: "Middle yearly pay before tax of jobs based in each area, in 2025.",
				places: ["england", "wales", "scotland"],
			},
		],
		meanings: [
			{
				term: "Average weekly pay",
				meaning:
					"All the pay in Great Britain divided by the number of employees, full time and part time. High earners pull it up.",
			},
			{
				term: "Real pay",
				meaning:
					"Pay with inflation taken out. If pay and prices both go up by 5%, real pay stays the same.",
			},
			{
				term: "Middle pay (median)",
				meaning:
					"Half of employees earn more and half earn less. Part-time jobs are included, so areas with more of them come out lower.",
			},
			{
				term: "Who is counted",
				meaning:
					"Employees only. People who work for themselves are not included.",
			},
		],
	},
	"house-prices": {
		title: "House prices in the UK",
		description:
			"The average UK house price since 1968, and the most and least expensive areas in England and Wales, from official figures.",
		chart: historyChart("house-prices"),
		findings: [HOUSE_PRICE_FINDING],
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
	"council-tax": {
		title: "Council tax in England",
		description:
			"The average council tax bill in England since 1993, and the areas with the highest and lowest bills, from official figures.",
		chart: historyChart("council-tax"),
		rankings: [
			{
				map: "council-tax",
				title: "Council tax, by council",
				about: "The average Band D bill in 2026-27, with police, fire and parish charges included.",
				places: ["england"],
			},
		],
		meanings: [
			{
				term: "Council tax band",
				meaning:
					"Each home in England is in a band from A to H, based on what it would have sold for in April 1991.",
			},
			{
				term: "Band D",
				meaning:
					"Homes worth £68,001 to £88,000 in 1991. Every other band is a fixed share of the Band D bill, from two thirds of it in Band A to double in Band H, so Band D is used to compare areas.",
			},
			{
				term: "Your bill",
				meaning:
					"It depends on your band, and on any discount. Someone living alone gets 25% off.",
			},
			{
				term: "Rest of the UK",
				meaning:
					"Wales has its own bands and Scotland sets its own rates, so they are not compared here. Northern Ireland has domestic rates in place of council tax.",
			},
		],
	},
	"life-expectancy": {
		title: "Life expectancy in the UK",
		description:
			"Life expectancy in the UK since the 1980s for men and women, and the areas where it is highest and lowest, from official figures.",
		chart: historyChart("life-expectancy"),
		findings: [LIFE_EXPECTANCY_FINDING],
		rankings: [
			{
				map: "life-expectancy",
				title: "Life expectancy, by council",
				about: "At birth, in years, halfway between the figures for men and women, in 2022 to 2024.",
				places: ["united-kingdom"],
			},
		],
		meanings: [
			{
				term: "Life expectancy at birth",
				meaning:
					"How long a baby would live, on average, if death rates stayed as they are now. It is not a prediction for anyone alive today.",
			},
			{
				term: "Three years together",
				meaning:
					"Deaths are counted over three years, so that one unusual year does not move the figure as much.",
			},
			{
				term: "By council",
				meaning:
					"Based on the people living in an area now, not those who were born there.",
			},
			{
				term: "Different years",
				meaning:
					"The UK figure is newer than the figures for council areas, which cover 2022 to 2024. City of London and Isles of Scilly have too few residents for a figure of their own.",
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
