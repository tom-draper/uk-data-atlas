import { Section } from "@/components/home/Section";
import { SubjectList } from "@/components/topics/SubjectList";

export function Topics() {
	return (
		<Section
			title="Explore by topic"
			about="Choose a topic to see how every area compares."
			more={{ label: "Browse all maps", href: "/maps" }}
			shaded
		>
			<div className="mt-9">
				<SubjectList />
			</div>
		</Section>
	);
}
