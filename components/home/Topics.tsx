import { Section } from "@/components/home/Section";
import { TopicList } from "@/components/topics/TopicList";

export function Topics() {
	return (
		<Section
			title="Explore by topic"
			about="Choose a topic to see how every area compares."
			more={{ label: "Browse all maps", href: "/maps" }}
			shaded
		>
			<div className="mt-9">
				<TopicList />
			</div>
		</Section>
	);
}
