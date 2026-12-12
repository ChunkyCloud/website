import React from "react";

interface Variables {
  Title: React.ReactNode;
  value: React.ReactNode;
}

const Step = ({ Title, value }: Variables) => {
  const formattedValue =
    typeof value === "number"
      ? new Intl.NumberFormat("en-US").format(value)
      : value;

  return (
    <div className="stat min-w-0 px-3 py-3 sm:px-4 text-center">
      <div className="stat-title whitespace-normal text-sm text-base-content/80">{Title}</div>
      <div className="stat-value whitespace-normal break-words text-2xl">{formattedValue}</div>
    </div>
  );
};

export default Step;
