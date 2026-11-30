export const getAgeColor = (age: number): string => {
	if (age <= 17) return "#10b981";
	if (age <= 29) return "#3b82f6";
	if (age <= 44) return "#8b5cf6";
	if (age <= 64) return "#f59e0b";
	return "#ef4444";
};
