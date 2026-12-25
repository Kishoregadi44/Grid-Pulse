import loadingCarUrl from "@/assets/editorial/loading-car.png?url";

export function CarLoader() {
  return (
    <div
      className="flex min-h-screen w-full items-center justify-center bg-[#090a0f]"
      role="status"
      aria-label="Loading"
    >
      <img
        src={loadingCarUrl}
        alt=""
        className="w-[150px] select-none object-contain motion-safe:animate-pulse sm:w-[200px]"
        style={{ height: "auto" }}
      />
    </div>
  );
}
