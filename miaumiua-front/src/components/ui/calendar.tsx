import * as React from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { DayPicker } from "react-day-picker";

import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

const FROM_YEAR = 1940;
const MESES = Array.from({ length: 12 }, (_, month) =>
  format(new Date(2020, month, 1), "LLL", { locale: es })
);

function YearMonthPanel({
  cursor,
  fromYear,
  toYear,
  onYear,
  onMonth,
  onBack,
}: {
  cursor: Date;
  fromYear: number;
  toYear: number;
  onYear: (year: number) => void;
  onMonth: (year: number, month: number) => void;
  onBack: () => void;
}) {
  const openYear = cursor.getFullYear();
  const rowRef = React.useRef<HTMLDivElement>(null);

  React.useLayoutEffect(() => {
    rowRef.current?.scrollIntoView({ block: "center" });
  }, [openYear]);

  const years: number[] = [];
  for (let year = fromYear; year <= toYear; year += 1) years.push(year);

  return (
    <div className="w-[252px] p-3">
      <div className="mb-2 flex justify-center">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium hover:bg-accent"
        >
          {openYear}
          <ChevronDown className="h-3.5 w-3.5 rotate-180" />
        </button>
      </div>
      <div className="h-[17.5rem] overflow-y-auto">
        {years.map((year) => {
          const abierto = year === openYear;
          return (
            <div key={year} ref={abierto ? rowRef : undefined}>
              <button
                type="button"
                onClick={() => onYear(year)}
                className={cn(
                  "w-full rounded-md px-3 py-1.5 text-left text-sm",
                  abierto
                    ? "bg-primary text-primary-foreground"
                    : "hover:bg-accent"
                )}
              >
                {year}
              </button>
              {abierto ? (
                <div className="grid grid-cols-3 gap-1 py-2">
                  {MESES.map((nombre, month) => {
                    const actual = year === cursor.getFullYear() && month === cursor.getMonth();
                    return (
                      <button
                        key={nombre}
                        type="button"
                        onClick={() => onMonth(year, month)}
                        className={cn(
                          "h-9 rounded-md text-sm capitalize",
                          actual
                            ? "bg-primary text-primary-foreground"
                            : "hover:bg-accent"
                        )}
                      >
                        {nombre}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  month,
  onMonthChange,
  fromYear = FROM_YEAR,
  toYear,
  ...props
}: CalendarProps) {
  const limite = toYear ?? new Date().getFullYear() + 15;
  const [view, setView] = React.useState<"days" | "years">("days");
  const [cursor, setCursor] = React.useState(() => month ?? new Date());

  React.useEffect(() => {
    if (month) setCursor(month);
  }, [month]);

  const goMonth = (next: Date) => {
    setCursor(next);
    onMonthChange?.(next);
  };

  if (view === "years") {
    return (
      <YearMonthPanel
        cursor={cursor}
        fromYear={fromYear}
        toYear={limite}
        onYear={(year) => goMonth(new Date(year, cursor.getMonth(), 1))}
        onMonth={(year, monthIndex) => {
          goMonth(new Date(year, monthIndex, 1));
          setView("days");
        }}
        onBack={() => setView("days")}
      />
    );
  }

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      locale={es}
      fromYear={fromYear}
      toYear={limite}
      className={cn("p-3", className)}
      classNames={{
        months: "flex flex-col sm:flex-row space-y-4 sm:space-x-4 sm:space-y-0",
        month: "space-y-4",
        caption: "flex justify-center pt-1 relative items-center px-8",
        caption_label: "text-sm font-medium",
        nav: "space-x-1 flex items-center",
        nav_button: cn(
          buttonVariants({ variant: "outline" }),
          "h-7 w-7 bg-transparent p-0 opacity-50 hover:opacity-100"
        ),
        nav_button_previous: "absolute left-1",
        nav_button_next: "absolute right-1",
        table: "w-full border-collapse space-y-1",
        head_row: "flex",
        head_cell:
          "text-muted-foreground rounded-md w-9 font-normal text-[0.8rem]",
        row: "flex w-full mt-2",
        cell: "h-9 w-9 text-center text-sm p-0 relative [&:has([aria-selected].day-range-end)]:rounded-r-md [&:has([aria-selected].day-outside)]:bg-accent/50 [&:has([aria-selected])]:bg-accent first:[&:has([aria-selected])]:rounded-l-md last:[&:has([aria-selected])]:rounded-r-md focus-within:relative focus-within:z-20",
        day: cn(
          buttonVariants({ variant: "ghost" }),
          "h-9 w-9 p-0 font-normal aria-selected:opacity-100"
        ),
        day_range_end: "day-range-end",
        day_selected:
          "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground",
        day_today: "bg-accent text-accent-foreground",
        day_outside:
          "day-outside text-muted-foreground opacity-50 aria-selected:bg-accent/50 aria-selected:text-muted-foreground aria-selected:opacity-30",
        day_disabled: "text-muted-foreground opacity-50",
        day_range_middle:
          "aria-selected:bg-accent aria-selected:text-accent-foreground",
        day_hidden: "invisible",
        ...classNames,
      }}
      {...props}
      month={cursor}
      onMonthChange={goMonth}
      components={{
        IconLeft: ({ ..._props }) => <ChevronLeft className="h-4 w-4" />,
        IconRight: ({ ..._props }) => <ChevronRight className="h-4 w-4" />,
        CaptionLabel: ({ displayMonth }) => (
          <button
            type="button"
            onClick={() => {
              goMonth(displayMonth);
              setView("years");
            }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium capitalize hover:bg-accent"
          >
            {format(displayMonth, "LLLL yyyy", { locale: es })}
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        ),
      }}
    />
  );
}
Calendar.displayName = "Calendar";

export { Calendar };
