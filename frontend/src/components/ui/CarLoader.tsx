import loadingCarUrl from "@/assets/editorial/loading-car.png?url";

export function CarLoader() {
  return (
    <div
      className="flex min-h-screen w-full items-center justify-center bg-transparent"
      role="status"
      aria-label="Loading"
    >
      <img
        src={loadingCarUrl}
        alt=""
        className="w-[116px] select-none object-contain motion-safe:animate-pulse sm:w-[140px]"
        style={{ height: "auto" }}
      />
    </div>
  );
}
