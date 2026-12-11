from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, model_validator

app = FastAPI(title="TripSphere Pricing & Discovery", version="1.0.0", description="Bounded service for auditable reservation quotes and discovery ranking.")
CENT = Decimal("0.01")

class QuoteRequest(BaseModel):
    nightlyRate: Decimal = Field(ge=0, le=Decimal("50000"))
    checkIn: date
    checkOut: date
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    guestCount: int = Field(ge=1, le=8)
    taxRate: Decimal = Field(default=Decimal("0.10"), ge=0, le=Decimal("0.30"))
    discountPercent: Decimal = Field(default=Decimal("0"), ge=0, le=Decimal("0.50"))
    seasonalMultiplier: Decimal = Field(default=Decimal("1"), ge=Decimal("0.5"), le=Decimal("3"))
    includedGuests: int = Field(default=2, ge=1, le=8)
    extraGuestRate: Decimal = Field(default=Decimal("25.00"), ge=0, le=Decimal("5000"))

    @model_validator(mode="after")
    def valid_stay(self):
        if self.checkOut <= self.checkIn:
            raise ValueError("Check-out must be after check-in")
        if (self.checkOut - self.checkIn).days > 30:
            raise ValueError("Stays can be up to 30 nights")
        return self

class Quote(BaseModel):
    occupancyFee: Decimal
    subtotal: Decimal
    tax: Decimal
    total: Decimal
    currency: str
    nights: int

@app.get("/health")
def health():
    return {"status": "ok", "service": "pricing"}

@app.post("/v1/quote", response_model=Quote)
def quote(request: QuoteRequest):
    nights = (request.checkOut - request.checkIn).days
    # Explicit Decimal math keeps currency rounding deterministic.
    occupancy = (request.extraGuestRate * max(0, request.guestCount-request.includedGuests) * nights).quantize(CENT, rounding=ROUND_HALF_UP)
    subtotal = ((request.nightlyRate * nights * request.seasonalMultiplier + occupancy) * (1 - request.discountPercent)).quantize(CENT, rounding=ROUND_HALF_UP)
    tax = (subtotal * request.taxRate).quantize(CENT, rounding=ROUND_HALF_UP)
    return Quote(occupancyFee=occupancy, subtotal=subtotal, tax=tax, total=subtotal + tax, currency=request.currency, nights=nights)

class Candidate(BaseModel):
    id: str
    city: str
    rating: Decimal = Field(ge=0, le=5)
    reviewCount: int = Field(ge=0)
    nightlyRate: Decimal = Field(ge=0)
    available: bool = True
    tags: list[str] = Field(default_factory=list)

class RankRequest(BaseModel):
    destination: str = Field(min_length=1, max_length=100)
    candidates: list[Candidate] = Field(max_length=500)
    guestCount: int = Field(default=2, ge=1, le=8)
    sort: Literal["recommended", "price", "rating"] = "recommended"

@app.post("/v1/rank")
def rank(request: RankRequest):
    destination = request.destination.casefold()
    matches = [c for c in request.candidates if c.available and destination in c.city.casefold()]
    def score(candidate: Candidate) -> Decimal:
        confidence = min(Decimal(candidate.reviewCount) / Decimal("40"), Decimal("1"))
        return candidate.rating * Decimal("0.75") + confidence * Decimal("0.25")
    if request.sort == "price":
        matches.sort(key=lambda c: (c.nightlyRate, -score(c)))
    elif request.sort == "rating":
        matches.sort(key=lambda c: (-c.rating, -c.reviewCount, c.nightlyRate))
    else:
        matches.sort(key=lambda c: (-score(c), c.nightlyRate))
    return {"items": [c.model_dump(mode="json") for c in matches], "ranking": "rating weighted 75%, review confidence weighted 25%; ties by lower nightly rate", "count": len(matches)}

class CancellationRequest(BaseModel):
    total: Decimal = Field(ge=0)
    hoursBeforeCheckIn: int = Field(ge=0, le=24 * 365)
    freeCancellationHours: int = Field(default=48, ge=0, le=24 * 365)
    feePercent: Decimal = Field(default=Decimal("1"), ge=0, le=1)

@app.post("/v1/cancellation-fee")
def cancellation_fee(request: CancellationRequest):
    fee = Decimal("0") if request.hoursBeforeCheckIn >= request.freeCancellationHours else (request.total * request.feePercent).quantize(CENT, rounding=ROUND_HALF_UP)
    return {"fee": fee, "refund": request.total - fee, "currencyPrecision": "0.01"}

@app.post("/v1/analytics/destinations")
def destination_analytics(request: RankRequest):
    totals: dict[str, dict[str, Decimal | int]] = {}
    for stay in request.candidates:
        key = stay.city.strip()
        if not key:
            continue
        row = totals.setdefault(key, {"stays": 0, "ratingTotal": Decimal("0"), "available": 0})
        row["stays"] = int(row["stays"]) + 1
        row["ratingTotal"] = Decimal(row["ratingTotal"]) + stay.rating
        row["available"] = int(row["available"]) + int(stay.available)
    result = [{"city": city, "stays": int(row["stays"]), "availableStays": int(row["available"]), "averageRating": (Decimal(row["ratingTotal"]) / int(row["stays"])).quantize(Decimal("0.01"))} for city, row in totals.items()]
    result.sort(key=lambda x: (-x["availableStays"], -x["averageRating"], x["city"]))
    return {"items": result, "basis": "property catalog candidate data supplied by the caller"}
