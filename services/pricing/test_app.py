from fastapi.testclient import TestClient
from app import app

client = TestClient(app)

def test_quote_uses_decimal_tax_and_rounding():
    response = client.post("/v1/quote", json={"nightlyRate":"199.99","checkIn":"2027-01-01","checkOut":"2027-01-04","currency":"USD","guestCount":2})
    assert response.status_code == 200
    assert response.json() == {"occupancyFee":"0.00","subtotal":"599.97","tax":"60.00","total":"659.97","currency":"USD","nights":3}

def test_quote_rejects_checkout_before_checkin():
    response = client.post("/v1/quote", json={"nightlyRate":"200","checkIn":"2027-01-03","checkOut":"2027-01-02","currency":"USD","guestCount":2})
    assert response.status_code == 422

def test_search_ranking_is_stable_and_filters_unavailable():
    response = client.post("/v1/rank", json={"destination":"Paris","candidates":[{"id":"1","city":"Paris","rating":"4.9","reviewCount":120,"nightlyRate":"320"},{"id":"2","city":"Paris","rating":"5","reviewCount":0,"nightlyRate":"250","available":False}]})
    assert response.status_code == 200
    assert [item["id"] for item in response.json()["items"]] == ["1"]

def test_cancellation_fee_is_free_inside_window():
    response = client.post("/v1/cancellation-fee", json={"total":"499.50","hoursBeforeCheckIn":72})
    assert response.json()["fee"] == 0
    assert response.json()["refund"] == 499.5

def test_extra_guest_fee_is_added_before_tax():
    response = client.post("/v1/quote", json={"nightlyRate":"100","checkIn":"2027-01-01","checkOut":"2027-01-03","currency":"USD","guestCount":3})
    assert response.status_code == 200
    assert response.json()["occupancyFee"] == "50.00"
    assert response.json()["total"] == "275.00"
