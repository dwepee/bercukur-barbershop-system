package services

import (
	"errors"
	"strings"

	"bercukur-api/internal/models"

	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

type MasterService struct {
	db *gorm.DB
}

func NewMasterService(db *gorm.DB) *MasterService {
	return &MasterService{db: db}
}

// --- DTOs ---

type ServiceResponse struct {
	models.Service
	DPAmount        float64 `json:"dp_amount"`
	RemainingAmount float64 `json:"remaining_amount"`
}

type CreateServiceInput struct {
	Name        string  `json:"name" binding:"required,min=2"`
	Description string  `json:"description"`
	Price       float64 `json:"price" binding:"required,gt=0"`
}

type UpdateServiceInput struct {
	Name        string  `json:"name" binding:"required,min=2"`
	Description string  `json:"description"`
	Price       float64 `json:"price" binding:"required,gt=0"`
	IsActive    *bool   `json:"is_active"`
}

type CreateBarberInput struct {
	FullName  string `json:"full_name" binding:"required,min=2"`
	Email     string `json:"email" binding:"required,email"`
	Phone     string `json:"phone" binding:"required,min=8"`
	Password  string `json:"password" binding:"required,min=6"`
	Specialty string `json:"specialty"`
	Bio       string `json:"bio"`
	PhotoURL  string `json:"photo_url"`
}

type UpdateBarberStatusInput struct {
	Status     string `json:"status" binding:"required,oneof=ready busy off"`
	StatusNote string `json:"status_note"`
}

// --- Services (Layanan Cukur) ---

func (s *MasterService) ListActiveServices() ([]ServiceResponse, error) {
	var services []models.Service
	if err := s.db.Where("is_active = ?", true).Order("created_at ASC").Find(&services).Error; err != nil {
		return nil, err
	}

	result := make([]ServiceResponse, 0, len(services))
	for _, svc := range services {
		dp := svc.Price * 0.5
		result = append(result, ServiceResponse{
			Service:         svc,
			DPAmount:        dp,
			RemainingAmount: svc.Price - dp,
		})
	}
	return result, nil
}

func (s *MasterService) CreateService(input CreateServiceInput) (*ServiceResponse, error) {
	svc := models.Service{
		Name:        strings.TrimSpace(input.Name),
		Description: strings.TrimSpace(input.Description),
		Price:       input.Price,
		IsActive:    true,
	}
	if err := s.db.Create(&svc).Error; err != nil {
		return nil, err
	}
	dp := svc.Price * 0.5
	return &ServiceResponse{
		Service:         svc,
		DPAmount:        dp,
		RemainingAmount: svc.Price - dp,
	}, nil
}

func (s *MasterService) UpdateService(id uuid.UUID, input UpdateServiceInput) (*ServiceResponse, error) {
	var svc models.Service
	if err := s.db.First(&svc, "id = ?", id).Error; err != nil {
		return nil, errors.New("SERVICE_NOT_FOUND")
	}

	svc.Name = strings.TrimSpace(input.Name)
	svc.Description = strings.TrimSpace(input.Description)
	svc.Price = input.Price
	if input.IsActive != nil {
		svc.IsActive = *input.IsActive
	}

	if err := s.db.Save(&svc).Error; err != nil {
		return nil, err
	}

	dp := svc.Price * 0.5
	return &ServiceResponse{
		Service:         svc,
		DPAmount:        dp,
		RemainingAmount: svc.Price - dp,
	}, nil
}

func (s *MasterService) DeactivateService(id uuid.UUID) error {
	res := s.db.Model(&models.Service{}).Where("id = ?", id).Update("is_active", false)
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return errors.New("SERVICE_NOT_FOUND")
	}
	return nil
}

// --- Barbers (Kapster) ---

func (s *MasterService) ListBarbers() ([]models.Barber, error) {
	var barbers []models.Barber
	err := s.db.Joins("JOIN users ON users.id = barbers.user_id").
		Where("users.is_active = ?", true).
		Preload("User").
		Order("barbers.created_at ASC").
		Find(&barbers).Error
	return barbers, err
}

func (s *MasterService) CreateBarber(input CreateBarberInput) (*models.Barber, error) {
	email := strings.ToLower(strings.TrimSpace(input.Email))
	phone := strings.TrimSpace(input.Phone)

	var existing int64
	if err := s.db.Model(&models.User{}).
		Where("LOWER(email) = ? OR phone = ?", email, phone).
		Count(&existing).Error; err != nil {
		return nil, err
	}
	if existing > 0 {
		return nil, errors.New("DUPLICATE_USER")
	}

	hashed, err := bcrypt.GenerateFromPassword([]byte(input.Password), bcrypt.DefaultCost)
	if err != nil {
		return nil, err
	}

	var createdBarber models.Barber
	err = s.db.Transaction(func(tx *gorm.DB) error {
		user := models.User{
			FullName:     strings.TrimSpace(input.FullName),
			Email:        email,
			Phone:        phone,
			PasswordHash: string(hashed),
			Role:         "barber",
			IsActive:     true,
		}
		if err := tx.Create(&user).Error; err != nil {
			return err
		}

		barber := models.Barber{
			UserID:    user.ID,
			Specialty: strings.TrimSpace(input.Specialty),
			Bio:       strings.TrimSpace(input.Bio),
			PhotoURL:  strings.TrimSpace(input.PhotoURL),
			Status:    "ready",
		}
		if err := tx.Create(&barber).Error; err != nil {
			return err
		}

		barber.User = user
		createdBarber = barber
		return nil
	})
	if err != nil {
		return nil, err
	}

	return &createdBarber, nil
}

func (s *MasterService) UpdateBarberStatus(barberID uuid.UUID, input UpdateBarberStatusInput) (*models.Barber, error) {
	var barber models.Barber
	if err := s.db.Preload("User").First(&barber, "id = ?", barberID).Error; err != nil {
		return nil, errors.New("BARBER_NOT_FOUND")
	}

	barber.Status = input.Status
	barber.StatusNote = strings.TrimSpace(input.StatusNote)

	if err := s.db.Save(&barber).Error; err != nil {
		return nil, err
	}
	return &barber, nil
}